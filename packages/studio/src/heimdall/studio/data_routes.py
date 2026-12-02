"""스튜디오 API 의 데이터 쪽: 출처 · 가져오기 · 클립 검수 · 규칙서 · 데이터셋 · 평가셋.

평가셋 · 데이터셋 · 규칙서 버전은 학습 코어가 읽는 잠긴 파일이라 폴더에서 바로 읽어요.
만드는 일(가져오기 · 평가셋 · 데이터셋)은 오래 걸릴 수 있어서 작업으로 줄 세워요.
"""

import json
import shutil
import uuid
from pathlib import Path
from typing import Annotated, Literal

import yaml
from fastapi import APIRouter, Query, Request, UploadFile
from fastapi import Path as UrlPath
from fastapi.responses import FileResponse
from huggingface_hub.errors import HfHubHTTPError
from psycopg.types.json import Jsonb
from pydantic import BaseModel

from heimdall.core.config import data_path
from heimdall.core.i18n import t
from heimdall.core.normalize import load_rulebook
from heimdall.data import splits
from heimdall.data.hub import plan_hub
from heimdall.data.ingest import MAX_CLIP_SECONDS, SILENCE_SECONDS, VAD, Labels, check_labels
from heimdall.data.records import ClipFlag, ClipStatus, Source, save_source
from heimdall.studio.auth import current_user
from heimdall.studio.db import connect
from heimdall.studio.experiments import Name
from heimdall.studio.jobs import (
	DatasetInput,
	EvalsetInput,
	EvaluateInput,
	ImportHfInput,
	ImportInput,
	enqueue,
)

router = APIRouter(prefix='/api')
"""데이터 쪽 엔드포인트 묶음."""

UrlName = Annotated[str, UrlPath(pattern=r'^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$')]
"""주소에 들어가는 버전 이름 · 클립 id. 데이터 폴더 밖을 가리키지 못하게 모양을 막아요."""


class SourceInput(Source):
	"""새 출처 (출처 장부 한 줄)."""

	id: Name


class TranscriptEdit(BaseModel):
	"""클립 정답 고치기.

	Attributes:
		text: 고친 정답. 말 없음 클립은 빈 문자열이에요.
		status: 고친 뒤 상태. 보통 confirmed, 2차 검수면 reviewed.
		flags: 품질 표시. None 이면 그대로 둬요.
		editor: 고친 사람. 로그인했으면 스튜디오가 로그인한 이름으로 바꿔 넣어요.
	"""

	text: str
	status: Literal['draft', 'confirmed', 'reviewed'] = 'confirmed'
	flags: list[ClipFlag] | None = None
	editor: str = ''


class SpeakerEdit(BaseModel):
	"""클립 화자 바꾸기. 이미 만든 평가셋 · 데이터셋 버전에는 반영되지 않아요 (잠긴 파일)."""

	speaker: Name


class RulebookInput(BaseModel):
	"""새 전사 규칙서 버전.

	Attributes:
		id: 버전 이름 (예: v2). rulebooks/<id>.yaml 로 저장해요.
		text: 규칙서 YAML 내용.
	"""

	id: Name
	text: str


class OpenTestInput(BaseModel):
	"""test split 열기 (최종 발표용 채점).

	Attributes:
		model: 채점할 모델 폴더나 이름.
		rulebook: 정규화에 쓸 규칙서 버전.
		model_version: 모델 버전 id (있으면).
	"""

	model: str
	rulebook: Name
	model_version: int | None = None


@router.get('/sources')
def list_sources() -> dict:
	"""출처 장부를 돌려줘요. 출처마다 가져온 녹음 수 · 길이(초) · 클립 수도 같이 줘요."""
	with connect() as conn:
		rows = conn.execute(
			'SELECT s.*, (SELECT count(*) FROM audio_file a WHERE a.source = s.id) AS files,'
			' (SELECT coalesce(sum(a.seconds), 0) FROM audio_file a WHERE a.source = s.id)'
			' AS seconds, (SELECT count(*) FROM clip c WHERE c.source = s.id) AS clips'
			' FROM source s ORDER BY s.id'
		).fetchall()
	return {row.pop('id'): row for row in rows}


@router.post('/sources')
def add_source(body: SourceInput) -> dict:
	"""출처를 더하거나 바꿔요."""
	save_source(body.id, Source.model_validate(body.model_dump(exclude={'id'})))
	return {'id': body.id}


@router.post('/uploads')
def upload(files: list[UploadFile]) -> dict:
	"""녹음 파일을 받아 uploads/<새 id>/ 에 저장해요. 돌려준 폴더로 /api/imports 를 불러요."""
	folder = data_path('uploads') / uuid.uuid4().hex
	folder.mkdir(parents=True)
	for file in files:
		# 브라우저가 보낸 이름에 경로가 섞여 있어도 이 폴더 밖에 쓰지 않게 이름만 써요
		name = Path(file.filename or '').name
		with (folder / (name if name not in ('', '..') else 'audio')).open('wb') as out:
			shutil.copyfileobj(file.file, out)
	return {'folder': str(folder), 'files': len(files)}


@router.post('/imports')
def import_audio(body: ImportInput) -> dict:
	"""녹음 폴더 가져오기 작업을 줄 세워요. 출처 · 동의는 줄 세우기 전에 확인해요."""
	check_labels(Labels(body.source, body.speaker, body.env, body.consent))
	with connect() as conn:
		return {'job': enqueue(conn, 'import', body)}


@router.get('/imports/hf/plan')
def import_hf_plan(
	repo: Annotated[str, Query(pattern=r'^[\w.-]+/[\w.-]+$')],
	split: Annotated[str, Query(pattern=r'^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$')],
	max_files: Annotated[int, Query(ge=0, le=100_000)] = 0,
) -> dict:
	"""받기 전에 보는 양이에요: split 파일 수 · 크기, 고른 만큼 받을 크기 · 디스크 어림 · 남은 공간.

	Raises:
		LookupError: 저장소를 찾지 못하거나 열 수 없을 때 (없는 이름 · 동의가 필요한 저장소).
	"""
	try:
		return plan_hub(repo, split, max_files)
	except HfHubHTTPError as error:
		raise LookupError(
			t(
				f'{repo} 저장소를 열지 못했어요 (이름 · 공개 여부 · 이용 동의를 봐요)',
				f"Couldn't open the {repo} repository (check the name, visibility and terms)",
			)
		) from error


@router.post('/imports/hf')
def import_hf(body: ImportHfInput) -> dict:
	"""허깅페이스 공개 데이터셋 가져오기 작업을 줄 세워요."""
	check_labels(Labels(body.source, env=body.env))
	with connect() as conn:
		return {'job': enqueue(conn, 'import_hf', body)}


FLAGGED_LIMIT = 20
"""전처리 화면에 보여줄 표시 붙은 클립 수."""


@router.get('/preprocess')
def preprocess_summary() -> dict:
	"""전처리(가져올 때 이미 해요) 전후 양 · 설정 · 상태별 클립 수 · 표시 붙은 클립이에요."""
	with connect() as conn:
		before = conn.execute(
			'SELECT count(*) AS files, coalesce(sum(seconds), 0) AS seconds FROM audio_file'
		).fetchone()
		after = conn.execute(
			'SELECT count(*) AS clips, coalesce(sum("end" - start), 0) AS seconds FROM clip'
		).fetchone()
		flags = conn.execute(
			'SELECT flag, count(*) AS clips FROM clip, jsonb_array_elements_text(flags) AS flag'
			' GROUP BY flag'
		).fetchall()
		flagged = conn.execute(
			'SELECT clip, source, flags, status, "end" - start AS seconds FROM clip'
			" WHERE flags <> '[]' ORDER BY status = 'new' DESC, clip LIMIT %s",
			(FLAGGED_LIMIT,),
		).fetchall()
	return {
		'before': before,
		'after': after,
		'flags': {row['flag']: row['clips'] for row in flags},
		'flagged': [{'id': Path(row['clip']).stem, **row} for row in flagged],
		'settings': {
			'sample_rate': 16000,
			'max_clip_seconds': MAX_CLIP_SECONDS,
			'min_silence_ms': VAD.min_silence_duration_ms,
			'pad_ms': VAD.speech_pad_ms,
			'silence_seconds': SILENCE_SECONDS,
		},
	}


@router.get('/clips')
def list_clips(
	status: ClipStatus | None = None,
	flag: ClipFlag | None = None,
	source: str | None = None,
	audio: str | None = None,
	order: Literal['time', 'confidence'] = 'time',
	limit: int = 50,
	offset: int = 0,
) -> dict:
	"""클립 목록을 돌려줘요. order=confidence 면 초안 자신감이 낮은 클립(먼저 검수할 것)부터요."""
	with connect() as conn:
		rows = conn.execute(
			'SELECT clip, audio, text, speaker, env, source, start, "end", status, confidence,'
			' words, flags, count(*) OVER () AS total FROM clip'
			' WHERE (%(status)s::text IS NULL OR status = %(status)s)'
			' AND (%(flag)s::text IS NULL OR flags @> jsonb_build_array(%(flag)s::text))'
			' AND (%(source)s::text IS NULL OR source = %(source)s)'
			' AND (%(audio)s::text IS NULL OR audio = %(audio)s)'
			" ORDER BY CASE WHEN %(order)s = 'confidence' THEN confidence END ASC NULLS LAST,"
			' audio, start, clip LIMIT %(limit)s OFFSET %(offset)s',
			{
				'status': status,
				'flag': flag,
				'source': source,
				'audio': audio,
				'order': order,
				'limit': min(max(limit, 1), 500),
				'offset': max(offset, 0),
			},
		).fetchall()
	clips = [{'id': Path(r['clip']).stem, **r} for r in rows]
	total = 0
	for clip in clips:
		total = clip.pop('total')
	return {'total': total, 'clips': clips}


@router.get('/clips/counts')
def clip_counts() -> dict[str, int]:
	"""상태별 클립 수를 돌려줘요 (검수 진행 표시용)."""
	with connect() as conn:
		rows = conn.execute('SELECT status, count(*) AS n FROM clip GROUP BY status').fetchall()
	return {row['status']: row['n'] for row in rows}


def _clip_key(clip_id: str) -> str:
	"""클립 id 를 DB 의 클립 경로로 바꿔요.

	Args:
		clip_id: 클립 id (wav 파일 이름에서 .wav 를 뺀 것).

	Returns:
		clips/<id>.wav.
	"""
	return f'clips/{clip_id}.wav'


@router.get('/clips/{clip_id}')
def get_clip(clip_id: UrlName) -> dict:
	"""클립 하나와 정답을 고친 이력을 돌려줘요."""
	with connect() as conn:
		clip = conn.execute(
			'SELECT clip, audio, text, speaker, env, source, start, "end", status, confidence,'
			' words, flags FROM clip WHERE clip = %s',
			(_clip_key(clip_id),),
		).fetchone()
		if clip is None:
			raise LookupError(t(f'클립 {clip_id} 이 없어요', f'No clip {clip_id}'))
		edits = conn.execute(
			'SELECT before, after, status, editor, at FROM clip_edit WHERE clip = %s ORDER BY id',
			(clip['clip'],),
		).fetchall()
	return {'id': clip_id, **clip, 'edits': edits}


@router.get('/clips/{clip_id}/audio')
def clip_audio(clip_id: UrlName) -> FileResponse:
	"""클립 wav 를 돌려줘요."""
	path = data_path(_clip_key(clip_id))
	if not path.exists():
		raise FileNotFoundError(
			t(f'클립 {clip_id} 의 음성이 없어요', f'Clip {clip_id} has no audio')
		)
	return FileResponse(path, media_type='audio/wav')


@router.put('/clips/{clip_id}/transcript')
def edit_transcript(clip_id: UrlName, body: TranscriptEdit, request: Request) -> dict:
	"""클립 정답을 고치고 이력을 남겨요 (고친 사람은 로그인한 이름)."""
	key = _clip_key(clip_id)
	user = current_user(request)
	editor = user.name if user else body.editor
	with connect() as conn:
		old = conn.execute('SELECT text FROM clip WHERE clip = %s FOR UPDATE', (key,)).fetchone()
		if old is None:
			raise LookupError(t(f'클립 {clip_id} 이 없어요', f'No clip {clip_id}'))
		conn.execute(
			'UPDATE clip SET text = %s, status = %s, flags = COALESCE(%s::jsonb, flags)'
			' WHERE clip = %s',
			(body.text, body.status, None if body.flags is None else Jsonb(body.flags), key),
		)
		conn.execute(
			'INSERT INTO clip_edit (clip, before, after, status, editor)'
			' VALUES (%s, %s, %s, %s, %s)',
			(key, old['text'], body.text, body.status, editor),
		)
	return {'id': clip_id, 'status': body.status}


@router.put('/clips/{clip_id}/speaker')
def change_speaker(clip_id: UrlName, body: SpeakerEdit) -> dict:
	"""클립 화자를 바꿔요. 평가셋은 화자 단위로 나누므로 다음 버전부터 반영돼요."""
	with connect() as conn:
		row = conn.execute(
			'UPDATE clip SET speaker = %s WHERE clip = %s RETURNING clip',
			(body.speaker, _clip_key(clip_id)),
		).fetchone()
	if row is None:
		raise LookupError(t(f'클립 {clip_id} 이 없어요', f'No clip {clip_id}'))
	return {'id': clip_id, 'speaker': body.speaker}


@router.get('/speakers')
def list_speakers() -> list[str]:
	"""클립에 쓰인 화자 id 예요 (이름 순)."""
	with connect() as conn:
		rows = conn.execute(
			"SELECT DISTINCT speaker FROM clip WHERE speaker <> '' ORDER BY speaker"
		).fetchall()
	return [row['speaker'] for row in rows]


@router.get('/rulebooks')
def list_rulebooks() -> list[dict]:
	"""전사 규칙서 버전과 내용을 돌려줘요."""
	paths = sorted(data_path('rulebooks').glob('*.yaml'))
	return [{'id': path.stem, 'text': path.read_text(encoding='utf-8')} for path in paths]


@router.post('/rulebooks')
def add_rulebook(body: RulebookInput) -> dict:
	"""새 규칙서 버전을 검사해서 저장하고 잠가요. 같은 이름은 다시 만들지 않아요."""
	path = data_path('rulebooks') / f'{body.id}.yaml'
	if path.exists():
		raise FileExistsError(
			t(
				f'규칙서 {body.id} 가 이미 있어요. 고치지 않고 새 버전으로 만들어요',
				f'Rulebook {body.id} already exists. Make a new version instead of editing it',
			)
		)
	path.parent.mkdir(parents=True, exist_ok=True)
	temp = path.with_suffix('.tmp')
	temp.write_text(body.text, encoding='utf-8')
	try:
		load_rulebook(temp)
	except yaml.YAMLError as e:
		temp.unlink()
		raise ValueError(
			t(f'규칙서 YAML 을 읽을 수 없어요: {e}', f"Can't read the rulebook YAML: {e}")
		) from e
	except ValueError:
		temp.unlink()
		raise
	temp.replace(path)
	path.chmod(0o444)
	return {'id': body.id}


def _versions(kind: str) -> list[dict]:
	"""버전 폴더(datasets · evalsets)의 이름과 info.json 을 돌려줘요.

	Args:
		kind: datasets 또는 evalsets.

	Returns:
		이름 순서로 [{'id', 'info'}].
	"""
	infos = sorted(data_path(kind).glob('*/info.json'))
	return [{'id': p.parent.name, 'info': json.loads(p.read_text(encoding='utf-8'))} for p in infos]


@router.get('/datasets')
def list_datasets() -> list[dict]:
	"""데이터셋 버전을 돌려줘요."""
	return _versions('datasets')


@router.post('/datasets')
def add_dataset(body: DatasetInput) -> dict:
	"""데이터셋 만들기 작업을 줄 세워요."""
	with connect() as conn:
		return {'job': enqueue(conn, 'dataset', body)}


@router.get('/evalsets')
def list_evalsets() -> list[dict]:
	"""평가셋 버전을 돌려줘요."""
	return _versions('evalsets')


@router.get('/evalsets/preview')
def preview_evalset(
	test: float = Query(0.1, gt=0, lt=1),
	dev: float = Query(0.1, gt=0, lt=1),
	seed: int = 0,
	general: Annotated[list[Name] | None, Query()] = None,
) -> dict:
	"""평가셋을 만들면 어떻게 나뉠지 미리 봐요. 만드는 것과 같은 규칙이고 파일은 쓰지 않아요.

	Raises:
		ValueError: 화자가 적어서 나눌 수 없을 때 (이유를 그대로 보여줘요).
	"""
	return splits.preview_evalset(test, dev, seed, tuple(general or ()))


@router.get('/evalsets/{name}')
def get_evalset(name: UrlName) -> dict:
	"""평가셋 하나의 정보와 test 를 연 기록을 돌려줘요."""
	folder = data_path('evalsets') / name
	info = folder / 'info.json'
	if not info.exists():
		raise FileNotFoundError(t(f'평가셋 {name} 이 없어요', f'No eval set {name}'))
	access = folder / 'test-access.jsonl'
	lines = access.read_text(encoding='utf-8').splitlines() if access.exists() else []
	return {
		'id': name,
		'info': json.loads(info.read_text(encoding='utf-8')),
		'test_access': [json.loads(line) for line in lines if line.strip()],
	}


@router.post('/evalsets')
def add_evalset(body: EvalsetInput) -> dict:
	"""평가셋 만들기 작업을 줄 세워요."""
	with connect() as conn:
		return {'job': enqueue(conn, 'evalset', body)}


@router.post('/evalsets/{name}/open-test')
def open_test(name: UrlName, body: OpenTestInput) -> dict:
	"""test split 채점 작업을 줄 세워요. 연 시각 · 모델은 채점할 때 test-access.jsonl 에 남아요."""
	if not (data_path('evalsets') / name / 'test.jsonl').exists():
		raise FileNotFoundError(
			t(f'평가셋 {name} 의 test split 이 없어요', f'Eval set {name} has no test split')
		)
	request = EvaluateInput(evalset=name, split='test', **body.model_dump())
	with connect() as conn:
		return {'job': enqueue(conn, 'evaluate', request)}
