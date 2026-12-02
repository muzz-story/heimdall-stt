"""설정: 외부 서비스 키와 스튜디오 언어예요.

외부 서비스 키는 허깅페이스 토큰처럼 작업이 쓰는 비밀 값이에요.

값은 저장소 밖 `~/.config/heimdall/.env` (이 사용자만 읽고 쓰기) 에 두고, API 는 넣었는지만
알려줘요. 값을 돌려주거나 로그에 남기지 않아요. 워커가 작업 프로세스를 띄울 때 환경변수로 넘겨요.
같은 이름의 환경변수가 이미 있으면 그 값이 먼저예요.

스튜디오 언어는 AI 초안 · 새 실험 · 공개 데이터 가져오기 · 바로 테스트가 쓰는 Whisper 언어 코드예요
(DB setting, 기본 ko). 실험은 만들 때의 언어를 config.yaml 에 남겨서, 채점은 그 실험의 언어를 써요.
"""

import os
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path
from typing import Final

from fastapi import APIRouter, Depends
from psycopg.types.json import Jsonb
from pydantic import BaseModel

from heimdall.core.i18n import t
from heimdall.studio.auth import require_admin
from heimdall.studio.db import connect, note

KEYS_FILE: Final = (
	Path(os.environ.get('XDG_CONFIG_HOME', Path.home() / '.config')) / 'heimdall' / '.env'
)
"""화면에서 넣은 키를 두는 파일."""

MAX_LENGTH: Final = 512
"""키 값의 최대 길이."""

LANGUAGE: Final = 'language'
"""setting 테이블에서 스튜디오 언어를 담는 이름."""

DEFAULT_LANGUAGE: Final = 'ko'
"""언어를 고르지 않았을 때의 언어."""


@dataclass(frozen=True)
class Key:
	"""화면에서 넣을 수 있는 키 하나.

	Attributes:
		label: 화면에 보일 이름 (한국어, 영어).
		url: 키를 만드는 곳.
		used: 이 키를 쓰는 곳 (한국어, 영어).
		check: 값이 맞는지 확인하는 함수 (네트워크). 확인 줄들을 돌려줘요.
	"""

	label: tuple[str, str]
	url: str
	used: tuple[str, str]
	check: Callable[[str], list[dict]] | None = None


HF_GATED: Final = ('pyannote/speaker-diarization-community-1',)
"""이용 조건에 동의해야 받을 수 있는 허깅페이스 저장소."""


def _row(label: str, ok: bool, message: str, url: str | None = None) -> dict:
	"""확인 결과 한 줄이에요."""
	return {'label': label, 'ok': ok, 'message': message, 'url': url}


def _gated(repo: str, token: str) -> dict:
	"""이 토큰의 계정이 저장소 이용 조건에 동의했는지 봐요."""
	from huggingface_hub import auth_check
	from huggingface_hub.errors import GatedRepoError, HfHubHTTPError

	url = f'https://huggingface.co/{repo}'
	try:
		auth_check(repo, token=token)
	except GatedRepoError:
		return _row(repo, False, t('이용 조건에 동의해 주세요', 'Accept the terms of use'), url)
	except HfHubHTTPError:
		return _row(
			repo,
			False,
			t(
				'이 토큰으로는 받을 수 없어요 (읽기 권한 확인)',
				"This token can't download it (check read access)",
			),
			url,
		)
	return _row(repo, True, t('받을 수 있어요', 'Can download'), url)


def check_hf(token: str) -> list[dict]:
	"""허깅페이스 토큰의 계정과, 게이트 저장소를 받을 수 있는지 봐요.

	Args:
		token: 허깅페이스 토큰.

	Returns:
		확인 줄들 (토큰, 저장소마다 하나씩).
	"""
	from huggingface_hub import whoami
	from huggingface_hub.errors import HfHubHTTPError

	try:
		account = whoami(token=token)['name']
	except HfHubHTTPError:
		return [
			_row(
				t('토큰', 'Token'),
				False,
				t(
					'토큰이 맞지 않아요. 새로 만들어 넣어 주세요',
					'The token is wrong. Create a new one and enter it',
				),
			)
		]
	# huggingface_hub 의 연결 오류(httpx2)는 OSError 가 아니라서 넓게 받아요
	except Exception:  # noqa: BLE001
		return [
			_row(
				t('토큰', 'Token'),
				False,
				t(
					'허깅페이스에 연결하지 못했어요. 인터넷 연결을 확인해 주세요',
					"Couldn't reach Hugging Face. Check the internet connection",
				),
			)
		]
	return [
		_row(t('토큰', 'Token'), True, t(f'계정 {account}', f'account {account}')),
		*(_gated(repo, token) for repo in HF_GATED),
	]


KEYS: Final = {
	'HF_TOKEN': Key(
		label=('허깅페이스 토큰', 'Hugging Face token'),
		url='https://huggingface.co/settings/tokens',
		used=(
			'화자 분리(pyannote community-1) · 게이트 데이터셋 가져오기',
			'speaker diarization (pyannote community-1) · gated dataset import',
		),
		check=check_hf,
	),
	'ANTHROPIC_API_KEY': Key(
		label=('Anthropic API 키', 'Anthropic API key'),
		url='https://platform.claude.com/settings/keys',
		used=('도우미 (선택) · Claude', 'assistant (optional) · Claude'),
	),
	'OPENAI_API_KEY': Key(
		label=('OpenAI API 키', 'OpenAI API key'),
		url='https://platform.openai.com/api-keys',
		used=('도우미 (선택) · OpenAI', 'assistant (optional) · OpenAI'),
	),
	'GEMINI_API_KEY': Key(
		label=('Gemini API 키', 'Gemini API key'),
		url='https://aistudio.google.com/apikey',
		used=('도우미 (선택) · Google Gemini', 'assistant (optional) · Google Gemini'),
	),
}
"""화면에서 넣을 수 있는 키. 새 서비스 키가 필요하면 여기에 한 줄 더해요."""


def read_keys() -> dict[str, str]:
	"""키 파일을 읽어요.

	Returns:
		이름 → 값. 파일이 없으면 빈 사전이에요.
	"""
	if not KEYS_FILE.exists():
		return {}
	values = {}
	for line in KEYS_FILE.read_text('utf-8').splitlines():
		name, sep, value = line.partition('=')
		if sep and not name.lstrip().startswith('#'):
			values[name.strip()] = value.strip()
	return values


def _write(values: dict[str, str]) -> None:
	"""키 파일을 이 사용자만 읽을 수 있게 통째로 다시 써요."""
	KEYS_FILE.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
	temp = KEYS_FILE.with_suffix('.tmp')
	# 만들 때부터 600 이라, 쓰는 동안에도 다른 사용자가 읽지 못해요
	fd = os.open(temp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
	with os.fdopen(fd, 'w', encoding='utf-8') as out:
		out.writelines(f'{name}={value}\n' for name, value in sorted(values.items()))
	temp.replace(KEYS_FILE)


def key_env() -> dict[str, str]:
	"""작업 프로세스에 넘길 환경변수예요. 이미 있는 환경변수가 키 파일보다 먼저예요."""
	return {**read_keys(), **os.environ}


def _known(name: str) -> Key:
	"""이름이 화면에서 넣을 수 있는 키인지 봐요."""
	if name not in KEYS:
		raise LookupError(
			t(
				f'{name} 는 화면에서 넣을 수 있는 키가 아니에요',
				f'{name} is not a key you can set here',
			)
		)
	return KEYS[name]


def _status(name: str) -> dict:
	"""키 하나의 상태예요. 값은 넣지 않아요."""
	key = KEYS[name]
	source = 'env' if os.environ.get(name) else 'file' if name in read_keys() else None
	return {
		'name': name,
		'label': t(*key.label),
		'url': key.url,
		'used': t(*key.used),
		'source': source,
	}


router = APIRouter(prefix='/api/settings', dependencies=[Depends(require_admin)])
"""설정 엔드포인트 묶음."""


class KeyValue(BaseModel):
	"""넣을 키 값."""

	value: str


@router.get('/keys')
def list_keys() -> list[dict]:
	"""키마다 넣었는지(source: env · file · None) 알려줘요."""
	return [_status(name) for name in KEYS]


@router.put('/keys/{name}')
def save_key(name: str, body: KeyValue) -> dict:
	"""키를 넣어요. 확인할 수 있는 키면 바로 확인 결과도 같이 줘요.

	Raises:
		ValueError: 값이 비었거나, 공백 · 줄바꿈이 있거나, 너무 길 때.
	"""
	key = _known(name)
	value = body.value.strip()
	if not value or len(value) > MAX_LENGTH or any(char.isspace() for char in value):
		raise ValueError(
			t(
				f'키는 공백 없이 {MAX_LENGTH}자 이하로 넣어 주세요',
				f'Enter the key without spaces, {MAX_LENGTH} characters at most',
			)
		)
	_write({**read_keys(), name: value})
	return {**_status(name), 'checks': key.check(value) if key.check else []}


@router.delete('/keys/{name}')
def delete_key(name: str) -> dict:
	"""화면에서 넣은 키를 지워요. 환경변수로 들어온 값은 그대로예요."""
	_known(name)
	_write({other: value for other, value in read_keys().items() if other != name})
	return _status(name)


@router.post('/keys/{name}/check')
def check_key(name: str) -> dict:
	"""지금 쓰이는 값(환경변수 먼저)으로 다시 확인해요.

	Raises:
		LookupError: 키를 넣지 않았을 때.
	"""
	key = _known(name)
	value = key_env().get(name)
	if not value:
		raise LookupError(
			t(f'{key.label[0]}를 아직 넣지 않았어요', f'{key.label[1]} is not set yet')
		)
	return {**_status(name), 'checks': key.check(value) if key.check else []}


def whisper_languages() -> dict[str, str]:
	"""Whisper 가 알아듣는 언어예요 (코드 → 영어 이름, 약 100개)."""
	from transformers.models.whisper.tokenization_whisper import LANGUAGES

	return LANGUAGES


def studio_language() -> str:
	"""스튜디오 언어 코드예요. 고르지 않았으면 ko 예요."""
	with connect() as conn:
		row = conn.execute('SELECT value FROM setting WHERE name = %s', (LANGUAGE,)).fetchone()
	return row['value'] if row else DEFAULT_LANGUAGE


class LanguageInput(BaseModel):
	"""고른 언어."""

	language: str


@router.get('/language')
def get_language() -> dict:
	"""스튜디오 언어와 고를 수 있는 언어 목록이에요."""
	choices = [{'code': code, 'name': name} for code, name in whisper_languages().items()]
	return {'language': studio_language(), 'choices': choices}


@router.put('/language')
def set_language(body: LanguageInput) -> dict:
	"""스튜디오 언어를 바꿔요. 이미 만든 실험은 만들 때의 언어 그대로예요.

	Raises:
		ValueError: Whisper 가 모르는 언어 코드일 때.
	"""
	if body.language not in whisper_languages():
		raise ValueError(
			t(
				f'Whisper 가 모르는 언어 코드예요: {body.language}',
				f"Whisper doesn't know the language code: {body.language}",
			)
		)
	with connect() as conn:
		conn.execute(
			'INSERT INTO setting (name, value) VALUES (%s, %s)'
			' ON CONFLICT (name) DO UPDATE SET value = EXCLUDED.value',
			(LANGUAGE, Jsonb(body.language)),
		)
	note(language=body.language)
	return get_language()
