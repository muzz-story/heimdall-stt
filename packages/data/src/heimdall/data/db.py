"""PostgreSQL 연결과 데이터 기록 테이블(출처 장부 · 원본 녹음 · 클립)을 정해요.

연결 주소는 환경변수 HEIMDALL_DB 로 받아요 (기본값: 같은 PC 의 heimdall DB). 테이블은 처음
연결할 때 없으면 만들어요. 평가셋 · 데이터셋 버전은 학습 코어가 읽는 잠긴 폴더라 DB 에 넣지 않아요.
"""

import os
from typing import Final

import psycopg
from psycopg.rows import DictRow, dict_row

DSN_ENV: Final = 'HEIMDALL_DB'
"""DB 연결 주소를 담는 환경변수 이름. 비밀번호가 들어갈 수 있어서 코드 · 설정에 적지 않아요."""

SCHEMA: Final = """
CREATE TABLE IF NOT EXISTS source (
	id text PRIMARY KEY,
	kind text NOT NULL CHECK (kind IN ('own', 'aihub', 'public', 'tts')),
	license text NOT NULL,
	upload boolean NOT NULL DEFAULT false,
	publish text NOT NULL DEFAULT 'exclude' CHECK (publish IN ('include', 'exclude'))
);
CREATE TABLE IF NOT EXISTS audio_file (
	id text PRIMARY KEY,
	source text NOT NULL REFERENCES source (id),
	origin text NOT NULL,
	sha256 text NOT NULL UNIQUE,
	seconds double precision NOT NULL,
	consent boolean NOT NULL DEFAULT false,
	added timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS clip (
	clip text PRIMARY KEY,
	audio text NOT NULL REFERENCES audio_file (id),
	text text NOT NULL DEFAULT '',
	speaker text NOT NULL DEFAULT '',
	env text NOT NULL DEFAULT '',
	source text NOT NULL REFERENCES source (id),
	start double precision NOT NULL,
	"end" double precision NOT NULL,
	status text NOT NULL DEFAULT 'new'
		CHECK (status IN ('new', 'draft', 'confirmed', 'reviewed')),
	confidence double precision,
	words jsonb NOT NULL DEFAULT '[]',
	flags jsonb NOT NULL DEFAULT '[]'
);
CREATE INDEX IF NOT EXISTS clip_audio ON clip (audio, start, clip);
CREATE INDEX IF NOT EXISTS clip_status ON clip (status);
CREATE TABLE IF NOT EXISTS clip_edit (
	id bigserial PRIMARY KEY,
	clip text NOT NULL REFERENCES clip (clip),
	before text NOT NULL,
	after text NOT NULL,
	status text NOT NULL,
	editor text NOT NULL DEFAULT '',
	at timestamptz NOT NULL DEFAULT now()
);
"""
"""데이터 기록 테이블. clip_edit 은 사람이 정답을 고친 이력이에요."""

_ready: set[tuple[str, str]] = set()
"""이 프로세스에서 이미 테이블을 확인한 (연결 주소, 스키마)."""


def connect(schema: str = SCHEMA) -> psycopg.Connection[DictRow]:
	"""DB 에 연결해요. 이 프로세스에서 처음이면 테이블을 만들어요.

	Args:
		schema: 확인할 테이블 정의. 스튜디오는 자기 테이블을 덧붙여 넘겨요.

	Returns:
		줄을 dict 로 돌려주는 연결. `with` 로 쓰면 끝날 때 커밋하고 닫혀요.

	Raises:
		psycopg.OperationalError: DB 에 연결할 수 없을 때.
	"""
	dsn = os.environ.get(DSN_ENV, 'dbname=heimdall')
	conn = psycopg.Connection[DictRow].connect(dsn, row_factory=dict_row)
	if (dsn, schema) not in _ready:
		with conn.transaction():
			# API 와 워커가 동시에 처음 연결해도 CREATE TABLE 이 부딪히지 않게 줄을 세워요
			conn.execute('SELECT pg_advisory_xact_lock(4242)')
			# 인자로 받은 str 은 LiteralString 이 아니라 타입 검사가 막아서 bytes 로 넘겨요
			conn.execute(schema.encode())
		_ready.add((dsn, schema))
	return conn
