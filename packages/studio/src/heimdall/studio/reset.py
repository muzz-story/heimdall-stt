"""처음부터 다시 (관리자만): 데이터 · 기록 · 로그를 모두 지우고 설정만 남겨요.

남는 것: 계정 · 로그인(app_user · session), 화면 설정(setting), 용어 사전(term_list), 전사
규칙서(rulebooks/), 외부 서비스 키 · 로그인 토큰 · 인증서(`~/.config/heimdall`, 데이터 폴더 밖).
지우는 것: 나머지 DB 테이블(출처 · 녹음 · 클립 · 실험 · 모델 · 작업 · 점수 · 감사 기록)과 데이터
폴더의 나머지. 실험 · 작업 번호도 1부터 다시 세요. 초기화한 요청은 빈 감사 기록의 첫 줄로 남아요.

작업이 돌거나 스튜디오가 띄운 서빙이 떠 있으면 하지 않아요. 로그 파일은 API · 워커가 열어 두고
쓰고 있어서 지우지 않고 비워요. 폴더는 먼저 `.trash-<시각>` 으로 옮겨 바로 답하고(clips 는 파일이
수십만 개예요), 뒤에서 지워요.
"""

import re
import shutil
import threading
import time
from pathlib import Path
from typing import Final

import psycopg
from fastapi import APIRouter, Depends
from psycopg import sql
from psycopg.rows import DictRow
from pydantic import BaseModel

from heimdall.core.config import data_path
from heimdall.core.i18n import t
from heimdall.studio.auth import require_admin
from heimdall.studio.db import SCHEMA, connect, note
from heimdall.studio.serving import server_status

KEPT_TABLES: Final = frozenset({'app_user', 'session', 'setting', 'term_list'})
"""남기는 테이블 (계정 · 로그인 · 화면 설정 · 용어 사전)."""

TABLES: Final = tuple(
	table
	for table in re.findall(r'CREATE TABLE IF NOT EXISTS (\w+)', SCHEMA)
	if table not in KEPT_TABLES
)
"""비우는 테이블 (스키마에 적은 순서)."""

KEPT_FOLDERS: Final = frozenset({'rulebooks', 'logs'})
"""데이터 폴더에서 남기는 것. logs 는 안을 비워요."""

LOG_FILES: Final = frozenset({'.log', '.out'})
"""지금 쓰고 있는 로그 파일 확장자 (비우기만 해요). 날짜가 붙은 지난 파일은 지워요."""

TRASH: Final = '.trash-'
"""지울 것을 옮겨 두는 폴더 이름 앞부분."""

CONFIRM: Final = ('초기화', 'reset')
"""잘못 누르지 않게 확인 칸에 적어야 하는 말."""

router = APIRouter(prefix='/api/reset', dependencies=[Depends(require_admin)])


class ResetInput(BaseModel):
	"""초기화 요청이에요.

	Attributes:
		confirm: 확인 칸에 적은 말. `초기화` 여야 해요.
	"""

	confirm: str


def _count(conn: psycopg.Connection[DictRow], table: str) -> int:
	"""테이블의 줄 수예요."""
	query = sql.SQL('SELECT count(*) AS rows FROM {}').format(sql.Identifier(table))
	row = conn.execute(query).fetchone()
	return row['rows'] if row else 0


def _blocker(conn: psycopg.Connection[DictRow]) -> str | None:
	"""지금 초기화하면 안 되는 이유예요 (돌고 있는 작업 · 스튜디오가 띄운 서빙). 없으면 None."""
	running = conn.execute("SELECT id FROM job WHERE status = 'running' ORDER BY id").fetchall()
	if running:
		ids = ', '.join(f'#{row["id"]}' for row in running)
		return t(
			f'작업이 돌고 있어요 ({ids}). 끝나거나 취소한 뒤 초기화해요',
			f'Jobs are running ({ids}). Reset after they finish or are canceled',
		)
	if server_status()['managed']:
		return t(
			'서빙이 떠 있어요. 10단계에서 끈 뒤 초기화해요',
			'Serving is running. Stop it in step 10, then reset',
		)
	return None


def _folders() -> list[Path]:
	"""데이터 폴더에서 지울 것들이에요."""
	root = data_path('')
	if not root.exists():
		return []
	return sorted(
		path
		for path in root.iterdir()
		if path.name not in KEPT_FOLDERS and not path.name.startswith(TRASH)
	)


def _empty_folders() -> list[str]:
	"""데이터 폴더 · 지난 로그를 휴지통 폴더로 옮기고 뒤에서 지워요. 쓰는 로그는 비워요.

	Returns:
		옮긴 데이터 폴더의 이름들.
	"""
	root = data_path('')
	folders = _folders()
	trash = root / f'{TRASH}{time.strftime("%Y%m%d-%H%M%S")}'
	trash.mkdir(parents=True, exist_ok=True)
	for path in folders:
		path.rename(trash / path.name)
	logs = data_path('logs')
	for path in sorted(logs.iterdir()) if logs.exists() else []:
		if path.is_file() and path.suffix in LOG_FILES:
			# API · 워커가 열어 두고 이어 쓰는 파일이라 지우면 로그가 사라져요
			path.write_bytes(b'')
		else:
			path.rename(trash / f'logs-{path.name}')
	threading.Thread(target=_remove_trash, args=(root,), daemon=True).start()
	return [path.name for path in folders]


def _remove_trash(root: Path) -> None:
	"""휴지통 폴더를 모두 지워요. 지우다 멈춘 지난 것도 같이 지워요."""
	for path in root.glob(f'{TRASH}*'):
		shutil.rmtree(path, ignore_errors=True)


@router.get('')
def preview() -> dict:
	"""초기화하면 지워질 것과, 지금 할 수 있는지예요.

	Returns:
		테이블별 줄 수(rows), 지울 데이터 폴더 이름(folders), 못 하는 이유(blocked, 없으면 None).
	"""
	with connect() as conn:
		rows = {table: _count(conn, table) for table in TABLES}
		blocked = _blocker(conn)
	return {'rows': rows, 'folders': [path.name for path in _folders()], 'blocked': blocked}


@router.post('')
def reset(body: ResetInput) -> dict:
	"""데이터 · 기록 · 로그를 모두 지워요. 설정(계정 · 키 · 도우미 · 규칙서 · 용어 사전)은 남겨요.

	Args:
		body: 확인 말.

	Returns:
		지운 테이블별 줄 수(rows)와 지운 데이터 폴더 이름(folders).

	Raises:
		ValueError: 확인 말이 틀렸거나, 작업이 돌거나 서빙이 떠 있을 때.
	"""
	if body.confirm.strip() not in CONFIRM:
		raise ValueError(
			t(f'확인 칸에 "{CONFIRM[0]}" 을 적어 주세요', f'Type "{CONFIRM[1]}" in the confirm box')
		)
	with connect() as conn:
		# 워커가 그 사이 작업을 꺼내 가지 못하게 job 을 잠근 뒤 확인하고 비워요
		conn.execute('LOCK TABLE job IN ACCESS EXCLUSIVE MODE')
		blocked = _blocker(conn)
		if blocked:
			raise ValueError(blocked)
		rows = {table: _count(conn, table) for table in TABLES}
		names = sql.SQL(', ').join(sql.Identifier(table) for table in TABLES)
		conn.execute(sql.SQL('TRUNCATE {} RESTART IDENTITY').format(names))
	folders = _empty_folders()
	note(rows=rows, folders=folders)
	return {'rows': rows, 'folders': folders}
