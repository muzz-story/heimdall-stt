"""모든 패키지 테스트가 같이 쓰는 도구: 테스트마다 빈 DB 스키마 · 빈 데이터 폴더."""

import os
import uuid
from collections.abc import Iterator
from pathlib import Path

import psycopg
import pytest
from psycopg.conninfo import make_conninfo

from heimdall.data.records import Source, save_source

TEST_DB_ENV = 'HEIMDALL_TEST_DB'
"""테스트용 DB 연결 주소 환경변수. 없으면 같은 PC 의 heimdall_test DB 를 써요."""

SOURCES = {
	'own-rec': {'kind': 'own', 'license': '본인 녹음'},
	'tts-check': {'kind': 'tts', 'license': '합성'},
	'pub-set': {'kind': 'public', 'license': 'CC-BY-4.0'},
}
"""테스트용 출처 장부."""


@pytest.fixture
def db(monkeypatch: pytest.MonkeyPatch) -> Iterator[str]:
	"""테스트 DB 에 빈 스키마를 하나 만들고, 이 테스트 동안 기록이 그 스키마에 쌓이게 해요.

	DB 가 없으면 건너뛰어요. GitHub 자동 검사(CI)에서는 건너뛰지 않고 실패해요.

	Args:
		monkeypatch: 연결 주소 환경변수를 바꿀 pytest 도구.

	Yields:
		이 테스트가 쓰는 연결 주소.
	"""
	base = os.environ.get(TEST_DB_ENV, 'dbname=heimdall_test')
	try:
		admin = psycopg.connect(base, autocommit=True, connect_timeout=3)
	except psycopg.OperationalError:
		if os.environ.get('CI'):
			raise
		pytest.skip(f'테스트 DB 에 연결할 수 없어요 ({TEST_DB_ENV})')
	schema = f't_{uuid.uuid4().hex[:12]}'
	admin.execute(f'CREATE SCHEMA {schema}'.encode())
	dsn = make_conninfo(base, options=f'-c search_path={schema}')
	monkeypatch.setenv('HEIMDALL_DB', dsn)
	yield dsn
	admin.execute(f'DROP SCHEMA {schema} CASCADE'.encode())
	admin.close()


@pytest.fixture
def data_root(db: str, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
	"""빈 임시 데이터 폴더와 빈 DB 스키마를 쓰게 바꾸고, 출처 장부만 넣어 둬요.

	Args:
		db: 빈 DB 스키마 연결 주소.
		tmp_path: pytest 임시 폴더.
		monkeypatch: 데이터 폴더 경로를 바꿀 pytest 도구.

	Returns:
		데이터 폴더.
	"""
	root = tmp_path / 'data'
	root.mkdir()
	monkeypatch.setattr('heimdall.core.config.DATA_ROOT', root)
	# 워커가 띄우는 CLI 프로세스도 같은 데이터 폴더를 보게 해요
	monkeypatch.setenv('HEIMDALL_DATA_ROOT', str(root))
	for source_id, source in SOURCES.items():
		save_source(source_id, Source.model_validate(source))
	return root
