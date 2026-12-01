"""데이터 기록(출처 장부 · 원본 녹음 · 클립)을 DB 에서 읽고 써요.

M3 부터 DB(PostgreSQL)가 기록의 정본이에요. 테이블은 `heimdall.data.db` 에 있어요.

- source: 출처 장부. 스튜디오 화면이나 sources.yaml + `heimdall-data load-files` 로 적어요.
- audio_file: 가져온 원본 녹음.
- clip: 녹음에서 자른 클립 (정답 · 검수 상태 포함).

M2 에서 쓰던 파일 기록(sources.yaml · raw/index.jsonl · transcripts/*.jsonl)은
`load_files` 로 옮겨요.
"""

import json
from pathlib import Path
from typing import Final, Literal

import psycopg
import yaml
from psycopg.rows import DictRow
from psycopg.types.json import Jsonb
from pydantic import BaseModel, Field, TypeAdapter

from heimdall.core.config import data_path
from heimdall.core.data import ClipRow
from heimdall.data.db import connect

INDEX: Final = 'raw/index.jsonl'
"""M2 의 원본 녹음 목록 파일 (데이터 폴더 기준). load_files 가 옮길 때만 읽어요."""

SourceKind = Literal['own', 'aihub', 'public', 'tts']
"""출처 종류. own = 직접 녹음. 평가셋에는 own 만 들어가요."""

ClipStatus = Literal['new', 'draft', 'confirmed', 'reviewed']
"""클립 정답 상태. new = 아직 정답 없음, draft = AI 초안, confirmed = 사람이 확정,
reviewed = 다른 사람(또는 다른 날)이 한 번 더 검수."""

ClipFlag = Literal['silence', 'noise', 'overlap']
"""클립 품질 표시. silence = 말 없음 클립, noise = 잡음이 심함, overlap = 여러 사람 말이 겹침."""

DONE: Final = frozenset({'confirmed', 'reviewed'})
"""사람이 확정한 상태. 이 클립만 데이터셋 · 평가셋에 들어가요."""


class Source(BaseModel):
	"""출처 장부의 출처 하나.

	Attributes:
		kind: 출처 종류.
		license: 라이선스나 이용 조건.
		upload: 클라우드 학습 패키지에 넣어도 되는지.
		publish: 모델 · 데이터를 공개할 때 처리 (include = 같이 공개, exclude = 빼기).
	"""

	kind: SourceKind
	license: str
	upload: bool = False
	publish: Literal['include', 'exclude'] = 'exclude'


class AudioFile(BaseModel):
	"""가져온 원본 녹음 하나.

	Attributes:
		id: 녹음 id (sha256 앞 16자리).
		source: 출처 장부의 출처 id.
		origin: 가져올 때의 원래 경로.
		sha256: 파일 내용 해시. 같은 파일을 두 번 가져오지 않게 써요.
		seconds: 녹음 길이(초).
		consent: 녹음된 사람 모두가 연구용 사용에 동의했는지.
	"""

	id: str
	source: str
	origin: str
	sha256: str
	seconds: float
	consent: bool = False


class ClipRecord(ClipRow):
	"""클립 하나의 기록. manifest 한 줄(ClipRow)에 자른 위치와 검수 상태를 더했어요.

	Attributes:
		audio: 이 클립을 자른 원본 녹음 id.
		start: 원본에서 시작 위치(초).
		end: 원본에서 끝 위치(초).
		status: 정답 상태.
		confidence: AI 초안의 평균 토큰 확률 (0~1). 낮을수록 먼저 검수할 클립이에요.
		words: AI 초안의 낱말별 (낱말, 확률). 확률이 낮은 낱말부터 들어 보면 돼요.
		flags: 품질 표시.
	"""

	audio: str
	start: float
	end: float
	status: ClipStatus = 'new'
	confidence: float | None = None
	words: list[tuple[str, float]] = Field(default_factory=list)
	flags: list[ClipFlag] = Field(default_factory=list)


def load_sources() -> dict[str, Source]:
	"""출처 장부를 읽어요.

	Returns:
		출처 id → 출처.
	"""
	with connect() as conn:
		rows = conn.execute('SELECT * FROM source ORDER BY id').fetchall()
	return {row.pop('id'): Source.model_validate(row) for row in rows}


def save_source(source_id: str, source: Source) -> None:
	"""출처 장부에 출처를 넣어요. 이미 있으면 내용을 바꿔요.

	Args:
		source_id: 출처 id.
		source: 출처 정보.
	"""
	with connect() as conn:
		conn.execute(
			'INSERT INTO source (id, kind, license, upload, publish)'
			' VALUES (%(id)s, %(kind)s, %(license)s, %(upload)s, %(publish)s)'
			' ON CONFLICT (id) DO UPDATE SET kind = EXCLUDED.kind, license = EXCLUDED.license,'
			' upload = EXCLUDED.upload, publish = EXCLUDED.publish',
			{'id': source_id, **source.model_dump()},
		)


def load_index() -> list[AudioFile]:
	"""가져온 원본 녹음 목록을 읽어요.

	Returns:
		가져온 순서대로 녹음 목록.
	"""
	with connect() as conn:
		rows = conn.execute(
			'SELECT id, source, origin, sha256, seconds, consent FROM audio_file ORDER BY added, id'
		).fetchall()
	return [AudioFile.model_validate(row) for row in rows]


def _clip_params(record: ClipRecord) -> dict[str, object]:
	"""클립 기록을 SQL 인자로 바꿔요. 낱말 확률 · 품질 표시는 jsonb 로 넣어요.

	Args:
		record: 클립 기록.

	Returns:
		칸 이름 → 값.
	"""
	return {**record.model_dump(), 'words': Jsonb(record.words), 'flags': Jsonb(record.flags)}


def _insert_clips(conn: psycopg.Connection[DictRow], records: list[ClipRecord]) -> None:
	"""클립 기록을 넣어요. 이미 있는 클립은 그대로 둬요 (사람이 고친 정답을 덮지 않아요).

	Args:
		conn: 열린 연결.
		records: 넣을 클립 기록.
	"""
	with conn.cursor() as cursor:
		cursor.executemany(
			'INSERT INTO clip (clip, audio, text, speaker, env, source, start, "end", status,'
			' confidence, words, flags) VALUES (%(clip)s, %(audio)s, %(text)s, %(speaker)s,'
			' %(env)s, %(source)s, %(start)s, %(end)s, %(status)s, %(confidence)s, %(words)s,'
			' %(flags)s) ON CONFLICT (clip) DO NOTHING',
			[_clip_params(record) for record in records],
		)


def _insert_audio(conn: psycopg.Connection[DictRow], audio: AudioFile) -> None:
	"""원본 녹음 한 줄을 넣어요. 이미 있으면 그대로 둬요.

	Args:
		conn: 열린 연결.
		audio: 넣을 녹음.
	"""
	conn.execute(
		'INSERT INTO audio_file (id, source, origin, sha256, seconds, consent)'
		' VALUES (%(id)s, %(source)s, %(origin)s, %(sha256)s, %(seconds)s, %(consent)s)'
		' ON CONFLICT (id) DO NOTHING',
		audio.model_dump(),
	)


def add_audio(audio: AudioFile, records: list[ClipRecord]) -> None:
	"""원본 녹음 하나와 거기서 자른 클립을 한 번에 기록해요.

	한 트랜잭션이라, 중간에 멈추면 아무것도 남지 않고 다시 실행할 때 처음부터 해요.

	Args:
		audio: 원본 녹음.
		records: 그 녹음의 클립 기록.
	"""
	with connect() as conn:
		_insert_audio(conn, audio)
		_insert_clips(conn, records)


def load_clips(audio: str | None = None) -> list[ClipRecord]:
	"""클립 기록을 읽어요.

	Args:
		audio: 녹음 id. 주면 그 녹음의 클립만 읽어요.

	Returns:
		녹음 id 순서, 그 안에서는 시간 순서대로 클립 기록.
	"""
	with connect() as conn:
		rows = conn.execute(
			'SELECT clip, audio, text, speaker, env, source, start, "end", status, confidence,'
			' words, flags FROM clip WHERE %(audio)s::text IS NULL OR audio = %(audio)s'
			' ORDER BY audio, start, clip',
			{'audio': audio},
		).fetchall()
	return [ClipRecord.model_validate(row) for row in rows]


def all_records() -> list[ClipRecord]:
	"""모든 녹음의 클립 기록을 읽어요.

	Returns:
		녹음 id 순서, 그 안에서는 시간 순서대로 클립 기록.
	"""
	return load_clips()


def update_clips(records: list[ClipRecord]) -> None:
	"""클립의 정답 · 상태 · 자신감 · 품질 표시를 바꿔요.

	Args:
		records: 바꿀 클립 기록. 클립 경로로 찾아요.
	"""
	with connect() as conn, conn.cursor() as cursor:
		cursor.executemany(
			'UPDATE clip SET text = %(text)s, status = %(status)s, confidence = %(confidence)s,'
			' words = %(words)s, flags = %(flags)s WHERE clip = %(clip)s',
			[_clip_params(record) for record in records],
		)


def _read_jsonl(path: Path) -> list[str]:
	"""JSON Lines 파일의 빈 줄이 아닌 줄을 읽어요. 파일이 없으면 빈 목록이에요.

	Args:
		path: 파일 경로.

	Returns:
		줄 목록.
	"""
	if not path.exists():
		return []
	return [line for line in path.read_text(encoding='utf-8').splitlines() if line.strip()]


def load_files() -> dict[str, int]:
	"""M2 의 파일 기록(sources.yaml · raw/index.jsonl · transcripts/*.jsonl)을 DB 로 옮겨요.

	여러 번 실행해도 돼요. 출처는 sources.yaml 내용으로 바꾸고, 녹음 · 클립은 없는 것만 넣어요.

	Returns:
		옮긴 출처 · 녹음 · 클립 수 (이미 있던 것 포함).
	"""
	sources_path = data_path('sources.yaml')
	raw = yaml.safe_load(sources_path.read_text(encoding='utf-8')) if sources_path.exists() else {}
	sources = TypeAdapter(dict[str, Source]).validate_python(raw or {})
	for source_id, source in sources.items():
		save_source(source_id, source)
	audio = [AudioFile.model_validate_json(line) for line in _read_jsonl(data_path(INDEX))]
	clips = 0
	with connect() as conn:
		for item in audio:
			records = [
				ClipRecord.model_validate_json(line)
				for line in _read_jsonl(data_path('transcripts') / f'{item.id}.jsonl')
			]
			_insert_audio(conn, item)
			_insert_clips(conn, records)
			clips += len(records)
	return {'sources': len(sources), 'audio': len(audio), 'clips': clips}


def write_manifest(path: Path, records: list[ClipRecord]) -> None:
	"""클립 기록을 학습 코어가 읽는 manifest(ClipRow 칸만)로 써요.

	Args:
		path: 쓸 manifest 경로.
		records: manifest 에 넣을 클립 기록.
	"""
	fields = set(ClipRow.model_fields)
	lines = [
		json.dumps(record.model_dump(include=fields), ensure_ascii=False) for record in records
	]
	path.write_text('\n'.join(lines) + '\n', encoding='utf-8')
