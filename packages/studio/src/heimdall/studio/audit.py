"""감사 기록: 누가 · 언제 · 어디서 · 무엇을 바꿨는지 DB `audit_log` 에 남겨요.

API 미들웨어가 바꾸는 요청(POST · PUT · DELETE)마다 한 줄을 남겨요: 경로 모양
(`PUT /api/settings/keys/{name}`) · 대상(경로 값) · 결과 코드 · 사람 · 접속 주소. 요청 본문은
남기지 않아요 (비밀번호 · 키가 들어 있어요). 처리기가 `note()` 로 덧붙인 값(작업 id · 로그인 이름
등)만 `detail` 에 들어가요 (`heimdall.studio.db.note`). 90일이 지난 줄은 지워요. 관리자만
`GET /api/audit` 로 읽어요.
"""

import threading
import time
from typing import Annotated, Final

from fastapi import APIRouter, Depends, Query, Request
from psycopg.types.json import Jsonb

from heimdall.studio.auth import client_address, require_admin
from heimdall.studio.db import ACTOR, connect

KEEP_DAYS: Final = 90
"""감사 기록 · 운영 로그를 두는 날 수."""

MUTATING: Final = frozenset({'POST', 'PUT', 'PATCH', 'DELETE'})
"""남기는 요청 방식."""

SKIPPED: Final = frozenset(
	{
		# 대화 · 받아쓰기 시험은 아무것도 바꾸지 않고, 전사 고침은 clip_edit 에 이미 남아요
		'/api/assistant/chat',
		'/api/serve/transcribe',
		'/api/clips/{clip_id}/transcript',
	}
)
"""바꾸는 요청이지만 남기지 않는 경로 모양."""

_pruned = 0.0
_prune_lock = threading.Lock()

router = APIRouter(prefix='/api/audit', dependencies=[Depends(require_admin)])


def record(
	action: str,
	*,
	actor: str | None,
	ip: str = '',
	target: str = '',
	status: int = 200,
	detail: dict | None = None,
) -> None:
	"""감사 기록 한 줄을 남겨요. 한 시간에 한 번 90일 지난 줄을 지워요.

	Args:
		action: 한 일 (`POST /api/auth/login` 같은 경로 모양, CLI 면 `CLI user add`).
		actor: 한 사람 (모르면 None).
		ip: 접속 주소.
		target: 대상 (경로 값 · 이름).
		status: 결과 코드 (400 이상이면 실패).
		detail: 덧붙일 값 (비밀은 넣지 않아요).
	"""
	global _pruned
	with connect() as conn:
		conn.execute(
			'INSERT INTO audit_log (actor, ip, action, target, status, detail)'
			' VALUES (%s, %s, %s, %s, %s, %s)',
			(actor, ip, action, target, status, Jsonb(detail or {})),
		)
		with _prune_lock:
			if time.time() - _pruned > 3600:
				conn.execute(
					'DELETE FROM audit_log WHERE at < now() - make_interval(days => %s)',
					(KEEP_DAYS,),
				)
				_pruned = time.time()


def wanted(request: Request) -> bool:
	"""이 요청을 감사 기록에 남길지예요 (바꾸는 요청이고 빼는 경로가 아니면)."""
	return request.method in MUTATING and _template(request) not in SKIPPED


def _template(request: Request) -> str:
	"""요청이 맞은 경로 모양이에요 (`/api/jobs/{job_id}/cancel`). 못 맞았으면 실제 경로."""
	return getattr(request.scope.get('route'), 'path', request.url.path)


def record_request(request: Request, status: int, detail: dict) -> None:
	"""미들웨어가 부르는 곳: 끝난 요청 하나를 남겨요."""
	target = ' '.join(f'{key}={value}' for key, value in request.path_params.items())
	record(
		f'{request.method} {_template(request)}',
		actor=ACTOR.get(),
		ip=client_address(request),
		target=target,
		status=status,
		detail=detail,
	)


@router.get('')
def list_audit(
	limit: Annotated[int, Query(ge=1, le=500)] = 100,
	before: int | None = None,
	actor: str | None = None,
	failed: bool = False,
) -> list[dict]:
	"""최근 감사 기록부터 돌려줘요. before 로 더 지난 것을 읽고, actor · failed 로 걸러요."""
	with connect() as conn:
		return conn.execute(
			'SELECT * FROM audit_log WHERE (%(before)s::bigint IS NULL OR id < %(before)s)'
			' AND (%(actor)s::text IS NULL OR actor = %(actor)s)'
			' AND (NOT %(failed)s OR status >= 400)'
			' ORDER BY id DESC LIMIT %(limit)s',
			{'before': before, 'actor': actor, 'failed': failed, 'limit': limit},
		).fetchall()
