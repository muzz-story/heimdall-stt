"""스튜디오 테이블(실험 · 학습 run · 모델 · 점수 · 작업 큐 · 용어 사전)과 DB 연결.

데이터 기록 테이블(출처 · 녹음 · 클립)은 `heimdall.data.db` 에 있고, 여기서는 그 뒤에 덧붙여요.
작업 큐는 pgmq 확장 없이 job 테이블 하나로 해요 (`heimdall.studio.jobs`).
"""

from contextvars import ContextVar
from typing import Final

import psycopg
from psycopg.rows import DictRow

from heimdall.data import db

SCHEMA: Final = (
	db.SCHEMA
	+ """
CREATE TABLE IF NOT EXISTS experiment (
	id bigserial PRIMARY KEY,
	parent bigint REFERENCES experiment (id),
	changes jsonb NOT NULL DEFAULT '[]',
	config jsonb NOT NULL,
	dataset text NOT NULL,
	evalset text NOT NULL,
	rulebook text NOT NULL,
	seeds jsonb NOT NULL,
	location text NOT NULL DEFAULT 'local' CHECK (location IN ('local', 'cloud')),
	note text NOT NULL DEFAULT '',
	created timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS run (
	id bigserial PRIMARY KEY,
	experiment bigint NOT NULL REFERENCES experiment (id),
	seed integer NOT NULL,
	status text NOT NULL DEFAULT 'queued',
	final text,
	UNIQUE (experiment, seed)
);
CREATE TABLE IF NOT EXISTS model_version (
	id bigserial PRIMARY KEY,
	run bigint REFERENCES run (id),
	parent bigint REFERENCES model_version (id),
	kind text NOT NULL,
	path text NOT NULL,
	created timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS job (
	id bigserial PRIMARY KEY,
	kind text NOT NULL,
	input jsonb NOT NULL,
	resource text NOT NULL CHECK (resource IN ('cpu', 'gpu')),
	status text NOT NULL DEFAULT 'queued'
		CHECK (status IN ('queued', 'running', 'done', 'failed', 'canceled')),
	progress jsonb,
	result jsonb,
	error text,
	attempts integer NOT NULL DEFAULT 0,
	created timestamptz NOT NULL DEFAULT now(),
	started timestamptz,
	heartbeat timestamptz,
	finished timestamptz
);
CREATE INDEX IF NOT EXISTS job_queue ON job (resource, status, id);
CREATE TABLE IF NOT EXISTS score (
	id bigserial PRIMARY KEY,
	job bigint REFERENCES job (id),
	model text NOT NULL,
	model_version bigint REFERENCES model_version (id),
	evalset text NOT NULL,
	split text NOT NULL,
	env text NOT NULL DEFAULT '',
	engine text NOT NULL,
	cer double precision NOT NULL,
	low double precision NOT NULL,
	high double precision NOT NULL,
	clips integer NOT NULL,
	created timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS eval_clip (
	job bigint NOT NULL REFERENCES job (id),
	clip text NOT NULL,
	env text NOT NULL DEFAULT '',
	ref text NOT NULL,
	hyp text NOT NULL,
	errors integer NOT NULL,
	chars integer NOT NULL,
	PRIMARY KEY (job, clip)
);
CREATE TABLE IF NOT EXISTS term_list (
	term text PRIMARY KEY,
	created timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS setting (
	name text PRIMARY KEY,
	value jsonb NOT NULL
);
CREATE TABLE IF NOT EXISTS app_user (
	id bigserial PRIMARY KEY,
	name text NOT NULL UNIQUE,
	role text NOT NULL CHECK (role IN ('admin', 'member')),
	password jsonb NOT NULL,
	created timestamptz NOT NULL DEFAULT now(),
	last_login timestamptz
);
CREATE TABLE IF NOT EXISTS session (
	id text PRIMARY KEY,
	user_id bigint NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
	expires timestamptz NOT NULL,
	created timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE experiment ADD COLUMN IF NOT EXISTS created_by text;
ALTER TABLE job ADD COLUMN IF NOT EXISTS created_by text;
CREATE TABLE IF NOT EXISTS audit_log (
	id bigserial PRIMARY KEY,
	at timestamptz NOT NULL DEFAULT now(),
	actor text,
	ip text NOT NULL DEFAULT '',
	action text NOT NULL,
	target text NOT NULL DEFAULT '',
	status integer NOT NULL,
	detail jsonb NOT NULL DEFAULT '{}'
);
CREATE INDEX IF NOT EXISTS audit_log_at ON audit_log (at);
"""
)
"""데이터 기록 테이블 + 스튜디오 테이블.

score 의 env 가 빈 줄은 전체 CER 이에요. eval_clip 은 채점 작업 하나의 클립별 정답 · 인식 결과예요.
term_list 는 바로 테스트 때 hotwords 로 넘기는 용어 사전이에요. setting 은 비밀이 아닌 화면 설정
(도우미 공급자 · 모델)이에요. 키는 DB 에 두지 않아요. app_user 는 로그인 계정(이름 · 역할 ·
scrypt 비밀번호 해시)이고, session 은 쿠키 토큰의 SHA-256 만 남겨요 (`heimdall.studio.auth`).
experiment · job 의 created_by 는 만든 사람 이름이에요 (계정 없는 모드면 비어요). audit_log 는
누가 무엇을 바꿨는지 남기는 감사 기록이에요 (`heimdall.studio.audit`, 90일).
"""

ACTOR: Final[ContextVar[str | None]] = ContextVar('actor', default=None)
"""지금 요청한 사람 이름이에요. API 미들웨어 · 워커가 정하고, 작업 · 실험의 created_by 로 남겨요."""

ADMIN: Final[ContextVar[bool]] = ContextVar('admin', default=True)
"""지금 요청이 관리자 일을 해도 되는지예요. API 미들웨어가 정해요 (워커 · CLI 는 그대로 True)."""

AUDIT: Final[ContextVar[dict | None]] = ContextVar('audit', default=None)
"""이번 요청의 감사 기록에 덧붙일 값이에요. 미들웨어가 빈 dict 를 두고 처리기가 채워요."""


def note(**values: object) -> None:
	"""이번 요청의 감사 기록에 값을 덧붙여요 (비밀은 넣지 않아요). 요청 밖이면 아무것도 안 해요."""
	detail = AUDIT.get()
	if detail is not None:
		detail.update(values)


def note_job(job: int, kind: str) -> None:
	"""이번 요청이 줄 세운 작업을 감사 기록에 덧붙여요 (한 요청에 여러 개일 수 있어요)."""
	detail = AUDIT.get()
	if detail is not None:
		detail.setdefault('jobs', []).append({'id': job, 'kind': kind})


def connect() -> psycopg.Connection[DictRow]:
	"""DB 에 연결해요. 처음이면 데이터 · 스튜디오 테이블을 모두 만들어요.

	Returns:
		줄을 dict 로 돌려주는 연결.
	"""
	return db.connect(SCHEMA)
