"""감사 기록 · 운영 로그 테스트: 남기는 것 · 안 남기는 것(비밀 · query) · 관리자만 · 90일."""

import json
import logging
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from heimdall.studio import audit, auth, logs, settings
from heimdall.studio.api import app
from heimdall.studio.db import connect

ADMIN = {'name': 'boss', 'password': 'correct horse battery'}
"""테스트 관리자."""

MEMBER = {'name': 'kim', 'password': 'member password 1'}
"""테스트 사용자."""


def _browser(host: str = '127.0.0.1') -> TestClient:
	"""한 기기의 브라우저예요."""
	return TestClient(app, base_url='http://127.0.0.1:8400', client=(host, 50000))


def test_changes_are_recorded_without_secrets_and_only_admins_read_them(
	data_root: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
	"""로그인 성공 · 실패, 키 저장, 작업 줄 세우기가 남고, 키 값은 어디에도 없어요."""
	monkeypatch.setattr(settings, 'KEYS_FILE', data_root / 'keys.env')
	auth.add_user(ADMIN['name'], ADMIN['password'], 'admin')
	auth.add_user(MEMBER['name'], MEMBER['password'], 'member')
	member = _browser('192.168.0.7')
	assert (
		member.post('/api/auth/login', json={**MEMBER, 'password': 'wrong one!'}).status_code == 401
	)
	assert member.post('/api/auth/login', json=MEMBER).status_code == 200
	assert member.post('/api/jobs', json={'kind': 'draft', 'input': {}}).status_code == 200
	assert member.get('/api/audit').status_code == 403
	admin = _browser()
	admin.post('/api/auth/login', json=ADMIN)
	secret = 'sk-ant-do-not-log-me'
	assert (
		admin.put('/api/settings/keys/ANTHROPIC_API_KEY', json={'value': secret}).status_code == 200
	)
	rows = admin.get('/api/audit').json()
	assert secret not in json.dumps(rows) and ADMIN['password'] not in json.dumps(rows)
	seen = [(row['action'], row['status'], row['actor']) for row in reversed(rows)]
	assert seen == [
		('POST /api/auth/login', 401, None),
		('POST /api/auth/login', 200, None),
		('POST /api/jobs', 200, 'kim'),
		('POST /api/auth/login', 200, None),
		('PUT /api/settings/keys/{name}', 200, 'boss'),
	]
	assert rows[0]['target'] == 'name=ANTHROPIC_API_KEY'
	assert rows[2]['detail']['jobs'][0]['kind'] == 'draft'
	assert rows[-1]['detail'] == {'name': 'kim'} and rows[-1]['ip'] == '192.168.0.7'
	failed = admin.get('/api/audit', params={'failed': True}).json()
	assert [row['status'] for row in failed] == [401]
	older = admin.get('/api/audit', params={'before': rows[1]['id'], 'actor': 'kim'}).json()
	assert [row['action'] for row in older] == ['POST /api/jobs']


@pytest.mark.usefixtures('data_root')
def test_old_rows_are_pruned_after_ninety_days(monkeypatch: pytest.MonkeyPatch) -> None:
	"""90일이 지난 줄은 다음 기록 때 지워요."""
	with connect() as conn:
		conn.execute(
			'INSERT INTO audit_log (at, action, status)'
			" VALUES (now() - interval '91 days', 'old', 200)"
		)
	monkeypatch.setattr(audit, '_pruned', 0.0)
	audit.record('CLI user add', actor='cli', target='kim')
	with connect() as conn:
		actions = [row['action'] for row in conn.execute('SELECT action FROM audit_log')]
	assert actions == ['CLI user add']


def test_operation_log_goes_to_a_daily_file_without_queries(
	data_root: Path, caplog: pytest.LogCaptureFixture
) -> None:
	"""바꾸는 요청은 운영 로그에 남고, 주소의 query 는 빠져요. 파일은 logs/<이름>.log 예요."""
	root = logging.getLogger()
	before = list(root.handlers)
	try:
		logs.setup('test')
		with caplog.at_level(logging.INFO, logger='heimdall.studio.request'):
			_browser().post('/api/jobs?token=secret-query', json={'kind': 'draft', 'input': {}})
			_browser().get('/api/sources')
	finally:
		for handler in [handler for handler in root.handlers if handler not in before]:
			handler.close()
			root.removeHandler(handler)
	lines = [record.getMessage() for record in caplog.records if record.name.endswith('request')]
	assert len(lines) == 1 and lines[0].startswith('POST /api/jobs 200')
	text = (data_root / 'logs' / 'test.log').read_text(encoding='utf-8')
	ours = [line for line in text.splitlines() if 'heimdall.studio.request' in line]
	assert len(ours) == 1 and 'POST /api/jobs 200' in ours[0] and 'secret' not in ours[0]
