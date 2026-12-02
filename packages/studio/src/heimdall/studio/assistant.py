"""도우미(LLM, 선택 기능): Claude · OpenAI · Gemini 중 고른 공급자로 대화하고 작업 계획을 내요.

화면 코드는 공통 인터페이스(대화 + 계획 도구 하나)만 불러서, 공급자를 바꿔도 같은 동작이에요.
도우미는 작업을 직접 줄 세우지 않아요. `propose_job` 도구로 계획만 내고, 사람이 화면에서 승인하면
버튼과 같은 `POST /api/jobs` 로 줄 세워요. 음성 · 전사 글자는 보내지 않고, 수 · 이름 · 점수 같은
메타데이터만 보내요. 공급자마다 API 키(설정 화면 키 파일) 또는 OAuth 로그인을 골라요:
Claude 는 `ant auth login`, Gemini 는 Google 애플리케이션 기본 사용자 인증 정보(Vertex AI)를
화면에서 브라우저로 로그인하고(`heimdall.studio.cli_login`), OpenAI 는 "Sign in with ChatGPT"
(`heimdall.studio.oauth`)예요. 로그인 정보는 각 도구의 저장소에 있고
스튜디오는 Claude · Gemini 쪽을 읽지 않아요 (SDK 가 찾아요).
"""

import json
import os
import shutil
import subprocess
from collections.abc import Callable
from dataclasses import dataclass, field
from pathlib import Path
from typing import Final, Literal, LiteralString, cast

import anthropic
import openai
from anthropic.types.beta import BetaMessageParam, BetaToolParam
from fastapi import APIRouter, Depends
from google import genai
from google.auth.exceptions import GoogleAuthError
from google.genai import types
from openai.types.responses import FunctionToolParam, Response, ResponseInputParam
from psycopg.types.json import Jsonb
from pydantic import BaseModel, Field, ValidationError

from heimdall.core.config import data_path
from heimdall.core.i18n import t
from heimdall.studio import oauth
from heimdall.studio.auth import require_admin
from heimdall.studio.db import connect
from heimdall.studio.jobs import KINDS
from heimdall.studio.settings import key_env


class ProviderError(Exception):
	"""공급자 API 가 실패했어요 (키 · 요금 · 연결 · 모델 이름). 화면에 그대로 보여줘요."""


@dataclass(frozen=True)
class Provider:
	"""도우미 공급자 하나.

	Attributes:
		label: 화면 이름.
		key: 설정 화면의 키 이름 (`~/.config/heimdall/.env`).
		models: 고르기 쉬운 모델 이름. 첫 번째가 기본이에요. 다른 이름도 직접 넣을 수 있어요.
	"""

	label: str
	key: str
	models: tuple[str, ...]


PROVIDERS: Final = {
	'anthropic': Provider(
		'Anthropic Claude',
		'ANTHROPIC_API_KEY',
		('claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5'),
	),
	'openai': Provider('OpenAI', 'OPENAI_API_KEY', ('gpt-6.2-astra',)),
	'gemini': Provider('Google Gemini', 'GEMINI_API_KEY', ('gemini-pro-latest',)),
}
"""고를 수 있는 공급자."""
# shortcut: OpenAI · Gemini 기본 모델 이름은 2026-11 문서 기준이에요. 바뀌면 설정에서 직접 넣어요

CLAUDE_FALLBACK: Final = frozenset(
	{
		'claude-fable-5-2',
		'claude-fable-5-1',
		'claude-opus-5-5',
		'claude-opus-5',
		'claude-sonnet-5-5',
	}
)
"""서버 쪽 대체 모델(`fallbacks`)을 받는 Claude 모델. 거절하면 대체 모델이 이어 답해요."""

TOOL: Final = 'propose_job'
"""도우미가 작업 계획을 낼 때 부르는 도구 이름."""

PROPOSABLE: Final = tuple(kind for kind in KINDS if kind not in {'import', 'cloud_result'})
"""도우미가 계획으로 낼 수 있는 작업. 녹음 가져오기(동의) · 클라우드 결과(파일)는 사람이 해요."""

TOOL_SCHEMA: Final = {
	'type': 'object',
	'properties': {
		'kind': {'type': 'string', 'enum': list(PROPOSABLE)},
		'input': {'type': 'object', 'description': '작업 입력. 시스템 안내의 종류별 형식을 따라요'},
		'summary': {'type': 'string', 'description': '화면에 보일 한 줄 계획 (한국어 해요체)'},
	},
	'required': ['kind', 'input', 'summary'],
}
"""계획 도구 입력 형식. 세 공급자에 같은 JSON Schema 를 넘겨요."""

TOOL_DESCRIPTION: Final = (
	'사용자에게 작업 하나를 제안해요. 바로 실행되지 않고, 사용자가 화면에서 승인해야 줄 서요.'
)
"""계획 도구 설명."""

GUIDE: Final = """너는 Heimdall STT 스튜디오의 도우미야.
한국어 STT(Whisper) 를 학습 · 평가 · 서빙하는 개인 연구 도구를 쓰는 사람을 도와.
답은 한국어 해요체로 짧게 (3~6문장) 써.

- 사용자 메시지 앞의 [지금 상태] 는 스튜디오 기록(수 · 이름 · 점수)이야. 이것을 근거로 답하고,
  없는 값은 지어내지 말고 모른다고 말해.
- 작업을 하자고 할 때는 {tool} 도구로 계획을 내. 직접 실행되지 않고 사용자가 승인해야 줄 서.
  계획마다 입력은 아래 형식을 정확히 따라. 확실하지 않은 값은 계획을 내지 말고 먼저 물어봐.
- 실험은 한 번에 하나만 바꿔. 중요한 비교는 시드 3회 평균이야. 점수는 CER(글자 오류율)이고
  95% 범위가 겹치면 차이가 있다고 하지 마.
- test split 은 최종 발표용으로 잠겨 있어. test 채점 계획은 내지 말고, 평가 화면에서 직접 열라고 해.
- 상용 STT API 출력을 학습 정답으로 쓰자고 하지 마. 음성 · 전사 글자는 받지 않아.

작업 종류별 입력 형식 (JSON Schema):
{schemas}
"""
"""시스템 안내. 바뀌지 않는 부분만 두고, 지금 상태는 사용자 메시지에 붙여요."""


_AUTH_HINT: Final = {
	'key': (
		'키가 맞지 않아요. 설정에서 다시 넣어 주세요',
		'The key is wrong. Enter it again in Settings',
	),
	'oauth': (
		'로그인이 끝났거나 권한이 없어요. 설정에서 다시 로그인해 주세요',
		'The sign-in expired or lacks permission. Sign in again in Settings',
	),
}
"""인증이 거절됐을 때 알려줄 말 (로그인 방법마다)."""


@dataclass
class Answer:
	"""공급자 답 하나: 글과 계획 도구 호출 입력."""

	text: str
	calls: list[dict] = field(default_factory=list)


class ChatTurn(BaseModel):
	"""대화 한 줄. 화면이 보낸 그대로예요 (도우미 줄에는 계획 요약이 들어 있어요)."""

	role: Literal['user', 'assistant']
	text: str = Field(min_length=1, max_length=8000)


Turns = list[ChatTurn]


class Choice(BaseModel):
	"""고른 공급자 · 모델 · 로그인 방법.

	Attributes:
		provider: 공급자.
		model: 모델 이름.
		auth: key = API 키, oauth = 공급자 로그인 (Claude ant · Gemini ADC · OpenAI ChatGPT).
		project: Gemini OAuth(Vertex AI)에 쓸 Google Cloud 프로젝트 id.
		location: Gemini OAuth(Vertex AI) 지역.
	"""

	provider: Literal['anthropic', 'openai', 'gemini']
	model: str = Field(min_length=1, max_length=100, pattern=r'^[\w.:/@-]+$')
	auth: Literal['key', 'oauth'] = 'key'
	project: str = Field(default='', max_length=64, pattern=r'^[a-z0-9-]*$')
	location: str = Field(default='global', min_length=1, max_length=40, pattern=r'^[a-z0-9-]+$')


Ask = Callable[[Choice, str | None, str, Turns], Answer]


def guide() -> str:
	"""시스템 안내예요 (작업 종류별 입력 형식 포함)."""
	schemas = {kind: KINDS[kind].input.model_json_schema() for kind in PROPOSABLE}
	return GUIDE.format(tool=TOOL, schemas=json.dumps(schemas, ensure_ascii=False))


def _ask_claude(choice: Choice, secret: str | None, system: str, turns: Turns) -> Answer:
	"""Claude(Messages API)로 물어요. 안전 분류기가 거절하면 대체 모델이 이어 답하게 해요.

	secret 이 없으면(OAuth) SDK 가 `ant auth login` 로그인 정보를 찾아요.
	"""
	model = choice.model
	fallback = model in CLAUDE_FALLBACK
	# SDK 의 메시지 형식은 역할마다 나뉜 Union 이라, 같은 모양의 사전을 그대로 넘겨요
	messages = cast(
		list[BetaMessageParam], [{'role': turn.role, 'content': turn.text} for turn in turns]
	)
	tool: BetaToolParam = {
		'name': TOOL,
		'description': TOOL_DESCRIPTION,
		'input_schema': TOOL_SCHEMA,
	}
	try:
		client = anthropic.Anthropic(api_key=secret) if secret else anthropic.Anthropic()
		reply = client.beta.messages.create(
			model=model,
			max_tokens=16000,
			system=system,
			messages=messages,
			tools=[tool],
			output_config={'effort': 'medium'},
			betas=['server-side-fallback-2026-07-01'] if fallback else anthropic.omit,
			fallbacks='default' if fallback else anthropic.omit,
		)
	except anthropic.AuthenticationError as e:
		raise ProviderError(f'Anthropic {t(*_AUTH_HINT[choice.auth])}') from e
	except anthropic.APIError as e:
		raise ProviderError(f'Anthropic: {e.message}') from e
	if reply.stop_reason == 'refusal':
		return Answer(
			t(
				'이 요청에는 답하지 않을게요. 다르게 물어봐 주세요.',
				"I won't answer this request. Please ask differently.",
			)
		)
	text = ''.join(block.text for block in reply.content if block.type == 'text')
	calls = [
		dict(block.input)
		for block in reply.content
		if block.type == 'tool_use' and block.name == TOOL and isinstance(block.input, dict)
	]
	return Answer(text, calls)


def _openai_reply(client: openai.OpenAI, plan: bool, **request: object) -> Response:
	"""Responses API 답이에요.

	ChatGPT 플랜(OAuth)은 store=False · stream=True 로만 받아서, 완료 이벤트까지 기다려요.
	"""
	if not plan:
		return client.responses.create(**request)  # type: ignore[call-overload]
	final = None
	for event in client.responses.create(**request, store=False, stream=True):  # type: ignore[call-overload]
		if event.type == 'response.failed':
			raise ProviderError(f'OpenAI: {event.response.error}')
		if event.type == 'response.completed':
			final = event.response
	if final is None:
		raise ProviderError(
			t(
				'OpenAI 답이 끝까지 오지 않았어요. 다시 물어봐 주세요',
				"OpenAI's answer didn't arrive in full. Please ask again",
			)
		)
	return final


def _ask_openai(choice: Choice, secret: str | None, system: str, turns: Turns) -> Answer:
	"""OpenAI(Responses API)로 물어요. OAuth 면 secret 이 ChatGPT 로그인 액세스 토큰이에요."""
	tool: FunctionToolParam = {
		'type': 'function',
		'name': TOOL,
		'description': TOOL_DESCRIPTION,
		'parameters': TOOL_SCHEMA,
		'strict': False,
	}
	history: ResponseInputParam = [{'role': turn.role, 'content': turn.text} for turn in turns]
	try:
		plan = choice.auth == 'oauth'
		# 플랜 토큰은 문서대로 재시도하지 않아요 (한도 · 권한 오류를 바로 보여줘요)
		client = openai.OpenAI(api_key=secret, max_retries=0 if plan else 2)
		reply = _openai_reply(
			client, plan, model=choice.model, instructions=system, input=history, tools=[tool]
		)
	except openai.AuthenticationError as e:
		raise ProviderError(f'OpenAI {t(*_AUTH_HINT[choice.auth])}') from e
	except openai.APIError as e:
		raise ProviderError(f'OpenAI: {e.message}') from e
	calls = [
		json.loads(item.arguments)
		for item in reply.output
		if item.type == 'function_call' and item.name == TOOL
	]
	return Answer(reply.output_text, calls)


def _gemini_client(choice: Choice, secret: str | None) -> genai.Client:
	"""API 키면 Gemini API, OAuth 면 Vertex AI(애플리케이션 기본 인증 정보) 클라이언트예요."""
	if secret:
		return genai.Client(api_key=secret)
	return genai.Client(vertexai=True, project=choice.project, location=choice.location)


def _ask_gemini(choice: Choice, secret: str | None, system: str, turns: Turns) -> Answer:
	"""Gemini(generateContent)로 물어요. 도구를 SDK 가 알아서 부르지 않게 꺼요."""
	declaration = types.FunctionDeclaration(
		name=TOOL, description=TOOL_DESCRIPTION, parameters_json_schema=TOOL_SCHEMA
	)
	config = types.GenerateContentConfig(
		system_instruction=system,
		tools=[types.Tool(function_declarations=[declaration])],
		automatic_function_calling=types.AutomaticFunctionCallingConfig(disable=True),
	)
	contents = [
		types.Content(
			role='model' if turn.role == 'assistant' else 'user', parts=[types.Part(text=turn.text)]
		)
		for turn in turns
	]
	try:
		reply = _gemini_client(choice, secret).models.generate_content(
			model=choice.model, contents=contents, config=config
		)
	except GoogleAuthError as e:
		raise ProviderError(f'Gemini {t(*_AUTH_HINT[choice.auth])}') from e
	except genai.errors.APIError as e:
		raise ProviderError(f'Gemini: {e.message or e.status}') from e
	candidate = reply.candidates[0] if reply.candidates else None
	parts = (candidate.content.parts if candidate and candidate.content else None) or []
	text = ''.join(part.text for part in parts if part.text and not part.thought)
	calls = [
		dict(part.function_call.args or {})
		for part in parts
		if part.function_call and part.function_call.name == TOOL
	]
	return Answer(text, calls)


ASK: Final[dict[str, Ask]] = {
	'anthropic': _ask_claude,
	'openai': _ask_openai,
	'gemini': _ask_gemini,
}
"""공급자 → 묻는 함수. 모두 같은 꼴(고른 것, 키 · 토큰 또는 None, 시스템 안내, 대화) → 답이에요."""


def _has_key(provider: str) -> bool:
	"""공급자 키를 넣었는지 봐요 (환경변수 먼저)."""
	return bool(key_env().get(PROVIDERS[provider].key))


def _ant_status() -> dict:
	"""Claude OAuth: `ant auth status` 에 로그인한 프로필이 있는지예요 (요청은 보내지 않아요)."""
	ant = shutil.which('ant')
	if not ant:
		return {
			'ready': False,
			'signed_in': False,
			'detail': t(
				'ant 명령이 없어요. 스튜디오 API 가 도는 곳에 설치해요',
				'No ant command. Install it where the studio API runs',
			),
		}
	try:
		out = subprocess.run(
			[ant, 'auth', 'status'], capture_output=True, text=True, timeout=10, check=False
		).stdout
	except (OSError, subprocess.SubprocessError):
		return {
			'ready': False,
			'signed_in': False,
			'detail': t('ant auth status 를 읽지 못했어요', "Couldn't read ant auth status"),
		}
	signed = any('(active)' in line and 'Profile' in line for line in out.splitlines())
	detail = (
		t('로그인돼 있어요 (ant)', 'Signed in (ant)')
		if signed
		else t('로그인해요 (Anthropic Console 계정)', 'Sign in (Anthropic Console account)')
	)
	return {'ready': signed, 'signed_in': signed, 'detail': detail}


def _adc_file() -> Path:
	"""gcloud 가 애플리케이션 기본 인증 정보를 두는 파일이에요 (환경변수로 바꿀 수 있어요)."""
	if os.environ.get('GOOGLE_APPLICATION_CREDENTIALS'):
		return Path(os.environ['GOOGLE_APPLICATION_CREDENTIALS'])
	config = Path(os.environ.get('CLOUDSDK_CONFIG', Path.home() / '.config' / 'gcloud'))
	return config / 'application_default_credentials.json'


def _adc_status(project: str) -> dict:
	"""Gemini OAuth: 애플리케이션 기본 인증 정보가 있는지 · 프로젝트를 넣었는지예요."""
	# google.auth.default() 는 인증 정보가 없으면 GCE 메타데이터 서버를 기다려서 몇 초 걸려요.
	# 화면을 열 때마다 부르는 곳이라 파일만 봐요 (실제 확인은 대화할 때 SDK 가 해요)
	if not _adc_file().exists():
		return {
			'ready': False,
			'signed_in': False,
			'detail': t('로그인해요 (Google 계정)', 'Sign in (Google account)'),
		}
	if not project:
		return {
			'ready': False,
			'signed_in': True,
			'detail': t(
				'Google Cloud 프로젝트 id 를 넣어요 (Vertex AI 사용)',
				'Enter a Google Cloud project id (uses Vertex AI)',
			),
		}
	return {
		'ready': True,
		'signed_in': True,
		'detail': t(
			f'로그인돼 있어요 (gcloud · 프로젝트 {project})',
			f'Signed in (gcloud · project {project})',
		),
	}


def _chatgpt_status() -> dict:
	"""OpenAI OAuth: ChatGPT 로 로그인했고 플랜 사용을 승인했는지예요."""
	state = oauth.status()
	if not state['signed_in']:
		return {
			'ready': False,
			'signed_in': False,
			'detail': t(
				'ChatGPT 로 로그인해요 (Plus · Pro 플랜)', 'Sign in with ChatGPT (Plus or Pro plan)'
			),
		}
	if not state['plan']:
		return {
			'ready': False,
			'signed_in': True,
			'detail': t(
				'플랜 사용을 승인하지 않았어요. 다시 로그인해요',
				'Plan use was not approved. Sign in again',
			),
		}
	return {
		'ready': True,
		'signed_in': True,
		'detail': t(
			f'로그인돼 있어요 ({state["email"] or "ChatGPT"})',
			f'Signed in ({state["email"] or "ChatGPT"})',
		),
	}


def oauth_status(provider: str, choice: Choice) -> dict:
	"""공급자 OAuth 로그인 상태예요 (ready = 대화할 수 있음 · signed_in = 로그인했음 · detail)."""
	if provider == 'anthropic':
		return _ant_status()
	if provider == 'gemini':
		return _adc_status(choice.project)
	return _chatgpt_status()


def _credential(choice: Choice) -> str | None:
	"""고른 방법의 키나 토큰이에요. None 이면 SDK 가 로그인 정보를 찾아요.

	Raises:
		LookupError: 키를 넣지 않았거나 Gemini 프로젝트가 없을 때.
		ProviderError: ChatGPT 로그인이 없거나 끝났을 때.
	"""
	if choice.auth == 'key':
		key = key_env().get(PROVIDERS[choice.provider].key)
		if not key:
			label = PROVIDERS[choice.provider].label
			raise LookupError(
				t(f'설정에서 {label} 키를 넣어 주세요', f'Enter the {label} key in Settings')
			)
		return key
	if choice.provider == 'openai':
		try:
			return oauth.access_token()
		except oauth.SignInError as e:
			raise ProviderError(str(e)) from e
	if choice.provider == 'gemini' and not choice.project:
		raise LookupError(
			t(
				'설정에서 Google Cloud 프로젝트 id 를 넣어 주세요 (Vertex AI)',
				'Enter a Google Cloud project id in Settings (Vertex AI)',
			)
		)
	return None


def load_choice() -> Choice:
	"""저장한 공급자 · 모델이에요. 고른 적이 없으면 키를 넣은 첫 공급자의 기본 모델이에요."""
	with connect() as conn:
		row = conn.execute("SELECT value FROM setting WHERE name = 'assistant'").fetchone()
	if row:
		return Choice.model_validate(row['value'])
	provider = next((name for name in PROVIDERS if _has_key(name)), 'anthropic')
	return Choice.model_validate({'provider': provider, 'model': PROVIDERS[provider].models[0]})


def _local(text: str) -> str:
	"""데이터 폴더 · 홈 폴더 경로를 지워요 (사용자 이름이 공급자로 나가지 않게)."""
	return text.replace(str(data_path('')), '').replace(str(Path.home()), '~')


def snapshot(screen: str) -> str:
	"""지금 상태: 클립 수 · 출처 · 버전 · 실험 · 모델 · 점수 · 최근 작업 · GPU (음성 · 전사 뺌)."""
	from heimdall.studio.api import env  # api 가 이 모듈을 불러서, 부를 때 가져와요

	sql: dict[str, LiteralString] = {
		'clips': 'SELECT source, status, count(*) AS clips FROM clip GROUP BY source, status',
		'sources': 'SELECT id, kind, license, upload, publish FROM source ORDER BY id',
		'experiments': "SELECT id, parent, config->>'base_model' AS base,"
		" config->>'method' AS method, dataset, evalset, rulebook, seeds, location, note"
		' FROM experiment ORDER BY id DESC LIMIT 20',
		'models': 'SELECT m.id, m.kind, m.parent, m.path, r.experiment, r.seed FROM model_version m'
		' LEFT JOIN run r ON r.id = m.run ORDER BY m.id DESC LIMIT 30',
		'scores': 'SELECT model, model_version, evalset, split, cer, low, high, clips FROM score'
		" WHERE env = '' ORDER BY id DESC LIMIT 40",
		'jobs': 'SELECT id, kind, status, input, progress, left(error, 300) AS error FROM job'
		' ORDER BY id DESC LIMIT 10',
	}
	with connect() as conn:
		records = {name: conn.execute(query).fetchall() for name, query in sql.items()}
	versions = {
		folder: sorted(path.name for path in data_path(folder).glob('*') if path.is_dir())
		for folder in ('datasets', 'evalsets')
	}
	versions['rulebooks'] = sorted(path.stem for path in data_path('rulebooks').glob('*.yaml'))
	machine = env()
	state = {
		'screen': screen,
		'gpus': machine['gpus'],
		'disk_free_gb': machine['disk_free_gb'],
		**versions,
		**records,
	}
	return _local(json.dumps(state, ensure_ascii=False, default=str))


def _plans(calls: list[dict]) -> tuple[list[dict], list[str]]:
	"""계획 도구 호출을 작업 입력 형식으로 검사해요.

	Returns:
		승인할 수 있는 계획 (kind · input · summary), 형식이 맞지 않아 뺀 계획의 이유.
	"""
	plans: list[dict] = []
	dropped: list[str] = []
	for call in calls:
		kind = str(call.get('kind', ''))
		try:
			if kind not in PROPOSABLE:
				raise ValueError(
					t(
						f'도우미가 낼 수 없는 작업이에요: {kind}',
						f'The assistant cannot propose this job: {kind}',
					)
				)
			data = KINDS[kind].input.model_validate(call.get('input') or {}).model_dump(mode='json')
			if kind == 'evaluate' and data.get('split') == 'test':
				raise ValueError(
					t(
						'test 채점은 평가 화면에서 직접 열어요',
						'Open test scoring yourself on the evaluation screen',
					)
				)
		except (ValueError, ValidationError) as e:
			dropped.append(f'{kind}: {e}'.splitlines()[0][:200])
			continue
		plans.append({'kind': kind, 'input': data, 'summary': str(call.get('summary', ''))[:200]})
	return plans, dropped


router = APIRouter(prefix='/api/assistant')
"""도우미 엔드포인트 묶음."""


@router.get('')
def get_assistant() -> dict:
	"""고른 공급자 · 모델 · 로그인 방법과, 공급자마다 키 · OAuth 로그인 상태 · 추천 모델이에요."""
	choice = load_choice()
	providers = [
		{
			'id': name,
			'label': p.label,
			'key': p.key,
			'models': list(p.models),
			'key_set': _has_key(name),
			'oauth': oauth_status(name, choice),
		}
		for name, p in PROVIDERS.items()
	]
	mine = next(item for item in providers if item['id'] == choice.provider)
	ready = mine['key_set'] if choice.auth == 'key' else mine['oauth']['ready']
	return {**choice.model_dump(), 'ready': ready, 'providers': providers}


@router.put('', dependencies=[Depends(require_admin)])
def save_assistant(body: Choice) -> dict:
	"""공급자 · 모델을 골라 저장해요 (관리자만)."""
	with connect() as conn:
		conn.execute(
			'INSERT INTO setting (name, value) VALUES (%s, %s)'
			' ON CONFLICT (name) DO UPDATE SET value = EXCLUDED.value',
			('assistant', Jsonb(body.model_dump())),
		)
	return get_assistant()


class ChatRequest(BaseModel):
	"""도우미에게 보내는 대화. 첫 줄과 마지막 줄은 사용자 줄이에요."""

	messages: list[ChatTurn] = Field(min_length=1, max_length=40)
	screen: str = Field('', max_length=100)


@router.post('/chat')
def chat(body: ChatRequest) -> dict:
	"""대화를 이어가요. 마지막 사용자 줄 앞에 지금 상태를 붙여 보내요.

	Raises:
		ValueError: 대화가 사용자 줄로 시작하거나 끝나지 않을 때.
		LookupError: 고른 공급자의 키나 Gemini 프로젝트를 넣지 않았을 때.
		ProviderError: 공급자 API 가 실패했거나 ChatGPT 로그인이 없을 때.
	"""
	turns = body.messages
	if turns[0].role != 'user' or turns[-1].role != 'user':
		raise ValueError(
			t(
				'대화는 사용자 줄로 시작하고 끝나야 해요',
				'The conversation must start and end with a user turn',
			)
		)
	choice = load_choice()
	secret = _credential(choice)
	# 지금 상태를 붙이면 화면 입력 길이 제한을 넘을 수 있어서 검사 없이 만들어요
	last = ChatTurn.model_construct(
		role='user',
		# 시스템 안내는 한국어라, 화면이 영어면 답과 계획도 영어로 달라고 덧붙여요
		text=f'[지금 상태]\n{snapshot(body.screen)}\n\n{turns[-1].text}'
		+ t('', '\n\n[Reply in English, and write plan summaries in English.]'),
	)
	answer = ASK[choice.provider](choice, secret, guide(), [*turns[:-1], last])
	plans, dropped = _plans(answer.calls)
	return {'text': answer.text, 'plans': plans, 'dropped': dropped, **choice.model_dump()}
