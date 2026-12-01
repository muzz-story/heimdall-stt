"""스튜디오 로그인 테스트: 첫 관리자 · 로그인 · 역할 · 계정 관리 · 잠그기 · 작업 다시 하기."""

import logging
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from psycopg.types.json import Jsonb

from heimdall.studio import api, auth
from heimdall.studio.api import app
from heimdall.studio.db import connect

ADMIN = {'name': 'boss', 'password': 'correct horse battery'}
"""테스트 관리자."""

MEMBER = {'name': 'kim', 'password': 'member password 1'}
"""테스트 사용자."""


def _browser(host: str = '127.0.0.1') -> TestClient:
	"""한 기기의 브라우저예요 (쿠키를 따로 들고 있어요)."""
	return TestClient(app, base_url='http://127.0.0.1:8400', client=(host, 50000))


def _signed_in(account: dict, host: str = '127.0.0.1') -> TestClient:
	"""로그인한 브라우저예요."""
	browser = _browser(host)
	assert browser.post('/api/auth/login', json=account).status_code == 200
	return browser


@pytest.mark.usefixtures('data_root')
def test_without_accounts_only_this_pcs_own_pages_get_in() -> None:
	"""계정이 없으면 다른 PC 는 관리자를 못 만들고, 다른 사이트 페이지 · 다른 Host 도 막아요."""
	outside = _browser('192.168.0.7')
	sneaky = {**MEMBER, 'role': 'admin'}
	assert outside.post('/api/auth/users', json=sneaky).status_code == 403
	assert outside.get('/api/auth/users').status_code == 403
	here = _browser()
	for headers in [
		{'host': 'evil.example:8400'},
		{'sec-fetch-site': 'cross-site'},
		{'origin': 'http://evil.example'},
		{'origin': 'null'},
	]:
		assert here.get('/api/sources', headers=headers).status_code == 403, headers
		assert here.post('/api/auth/users', json=sneaky, headers=headers).status_code == 403
		assert here.post('/api/auth/setup', json=ADMIN, headers=headers).status_code == 400
	page = {'origin': 'http://localhost:5173', 'sec-fetch-site': 'same-site'}
	assert here.get('/api/sources', headers=page).status_code == 200
	assert here.get('/api/sources', headers={'host': '[::1]:8400'}).status_code == 200
	assert auth.has_users() is False


@pytest.mark.usefixtures('data_root')
def test_first_admin_only_here_then_every_request_needs_a_session() -> None:
	"""첫 관리자는 이 PC 에서 한 번만 만들고, 그 뒤엔 이 PC 에서도 로그인해야 해요."""
	assert _browser('192.168.0.7').post('/api/auth/setup', json=ADMIN).status_code == 400
	here = _browser()
	assert here.post('/api/auth/setup', json={**ADMIN, 'password': 'short'}).status_code == 400
	bad = here.post('/api/auth/setup', json={**ADMIN, 'name': '홍길동'})
	assert bad.status_code == 422 and '2~32자' in bad.json()['error']
	assert ADMIN['password'] not in bad.text
	reply = here.post('/api/auth/setup', json=ADMIN)
	assert reply.status_code == 200
	cookie = reply.headers['set-cookie'].lower()
	assert 'httponly' in cookie and 'samesite=strict' in cookie and 'secure' not in cookie
	# https 개발 서버 프록시 뒤에서 로그인하면 쿠키가 https 로만 다녀요
	for proto, secure in [('https', True), ('http,https', True), ('https,http', False)]:
		headers = {'x-forwarded-proto': proto}
		proxied = _browser().post('/api/auth/login', json=ADMIN, headers=headers)
		assert ('secure' in proxied.headers['set-cookie'].lower()) is secure, proto
	assert here.get('/api/sources').status_code == 200
	assert here.post('/api/auth/setup', json=MEMBER).status_code == 400
	stranger = _browser()
	assert stranger.get('/api/sources').status_code == 401
	assert stranger.get('/api/auth').json() == {
		'has_users': True,
		'signed_in': False,
		'user': None,
		'local': True,
	}
	assert here.get('/api/auth').json()['user']['role'] == 'admin'


@pytest.mark.usefixtures('data_root')
def test_members_work_but_only_admins_manage_users_keys_and_the_assistant() -> None:
	"""사용자는 단계 작업을 하고, 계정 · 키 · 도우미 설정은 관리자만 해요. 고친 사람도 남아요."""
	auth.add_user(ADMIN['name'], ADMIN['password'], 'admin')
	admin = _signed_in(ADMIN)
	assert admin.post('/api/auth/users', json=MEMBER).json()['role'] == 'member'
	assert admin.post('/api/auth/users', json=MEMBER).status_code == 409
	member = _signed_in(MEMBER, '192.168.0.7')
	assert member.get('/api/sources').status_code == 200
	queued = member.post('/api/jobs', json={'kind': 'draft', 'input': {}})
	assert queued.status_code == 200
	assert member.get(f'/api/jobs/{queued.json()["job"]}').json()['created_by'] == 'kim'
	for method, path in [
		('get', '/api/settings/keys'),
		('get', '/api/auth/users'),
		('post', '/api/assistant/anthropic/login'),
		('put', '/api/assistant'),
	]:
		assert member.request(method, path, json={}).status_code == 403, path
	assert admin.get('/api/settings/keys').status_code == 200
	names = [row['name'] for row in admin.get('/api/auth/users').json()]
	assert names == ['boss', 'kim']


@pytest.mark.usefixtures('data_root')
def test_admin_rules_keep_one_admin_and_resets_sign_people_out() -> None:
	"""마지막 관리자는 지우거나 내릴 수 없고, 비밀번호를 다시 정하면 그 사람은 로그아웃돼요."""
	boss = auth.add_user(ADMIN['name'], ADMIN['password'], 'admin')
	kim = auth.add_user(MEMBER['name'], MEMBER['password'], 'member')
	admin = _signed_in(ADMIN)
	member = _signed_in(MEMBER)
	assert admin.put(f'/api/auth/users/{boss.id}/role', json={'role': 'member'}).status_code == 400
	assert admin.delete(f'/api/auth/users/{boss.id}').status_code == 400
	reset = admin.put(f'/api/auth/users/{kim.id}/password', json={'password': 'fresh password 2'})
	assert reset.status_code == 200
	assert member.get('/api/sources').status_code == 401
	assert admin.put(f'/api/auth/users/{kim.id}/role', json={'role': 'admin'}).status_code == 200
	assert admin.delete(f'/api/auth/users/{kim.id}').status_code == 200
	assert admin.delete('/api/auth/users/999').status_code == 404


@pytest.mark.usefixtures('data_root')
def test_login_locks_after_misses_and_own_password_change_ends_other_sessions(
	monkeypatch: pytest.MonkeyPatch,
) -> None:
	"""다섯 번 틀리면 잠시 429, 내 비밀번호를 바꾸면 내 다른 기기는 로그아웃, 토큰은 그대로예요."""
	auth.add_user(ADMIN['name'], ADMIN['password'], 'admin')
	outside = _browser('192.168.0.7')
	wrong = {**ADMIN, 'password': 'wrong one!'}
	for _ in range(auth.FAIL_LIMIT):
		assert outside.post('/api/auth/login', json=wrong).status_code == 401
	assert outside.post('/api/auth/login', json=ADMIN).status_code == 429
	unknown = _browser('10.0.0.3').post('/api/auth/login', json={**ADMIN, 'name': 'nobody'})
	assert unknown.status_code == 401
	phone, laptop = _signed_in(ADMIN), _signed_in(ADMIN)
	change = {'current': ADMIN['password'], 'password': 'a brand new one'}
	assert laptop.post('/api/auth/password', json=change).status_code == 200
	assert laptop.get('/api/sources').status_code == 200
	assert phone.get('/api/sources').status_code == 401
	laptop.post('/api/auth/logout')
	assert laptop.get('/api/sources').status_code == 401
	monkeypatch.setenv('HEIMDALL_TOKEN', 'script-token')
	headers = {'Authorization': 'Bearer script-token'}
	assert phone.get('/api/settings/keys', headers=headers).status_code == 200


def test_members_only_use_uploads_and_data_folder_models(data_root: Path) -> None:
	"""사용자는 서버의 아무 폴더 · 모델 경로를 못 줘요. 관리자는 서버 폴더를 가져올 수 있어요."""
	auth.add_user(ADMIN['name'], ADMIN['password'], 'admin')
	auth.add_user(MEMBER['name'], MEMBER['password'], 'member')
	admin, member = _signed_in(ADMIN), _signed_in(MEMBER, '192.168.0.7')
	uploads = data_root / 'uploads' / 'abc'
	uploads.mkdir(parents=True)
	evaluate = {'evalset': 'eval-v1', 'rulebook': 'v1'}
	for kind, data, status in [
		('import', {'folder': '/etc', 'source': 'own'}, 403),
		('import', {'folder': f'{uploads}/../../..', 'source': 'own'}, 403),
		('import', {'folder': str(uploads), 'source': 'own'}, 200),
		('evaluate', {**evaluate, 'model': '/home/someone/model'}, 403),
		('evaluate', {**evaluate, 'model': '../outside/model'}, 403),
		('evaluate', {**evaluate, 'model': 'openai/whisper-tiny'}, 200),
		('evaluate', {**evaluate, 'model': str(data_root / 'runs' / 'm')}, 200),
		('draft', {'model': '/tmp/model'}, 403),
	]:
		reply = member.post('/api/jobs', json={'kind': kind, 'input': data})
		assert reply.status_code == status, (kind, data, reply.json())
	assert (
		admin.post(
			'/api/jobs',
			json={'kind': 'import', 'input': {'folder': '/data/aihub', 'source': 'own'}},
		).status_code
		== 200
	)


@pytest.mark.usefixtures('data_root')
def test_proxy_headers_cookie_name_limits_and_security_headers() -> None:
	"""프록시 헤더는 이 PC 의 프록시가 보낼 때만 믿어요. 한 이름을 여러 주소에서 맞혀도 잠가요."""
	auth.add_user(ADMIN['name'], ADMIN['password'], 'admin')
	https = {'x-forwarded-proto': 'https', 'x-forwarded-for': '203.0.113.9'}
	via_proxy = _browser().post('/api/auth/login', json=ADMIN, headers=https)
	assert via_proxy.headers['set-cookie'].startswith('__Host-heimdall_session=')
	assert 'secure' in via_proxy.headers['set-cookie'].lower()
	assert _browser().get('/api/sources', headers=https).status_code == 401
	direct = _browser('198.51.100.4').post('/api/auth/login', json=ADMIN, headers=https)
	assert direct.headers['set-cookie'].startswith('heimdall_session=')
	wrong = {**ADMIN, 'password': 'wrong one!'}
	for number in range(auth.NAME_FAIL_LIMIT):
		_browser(f'10.0.1.{number}').post('/api/auth/login', json=wrong)
	assert _browser('10.0.2.1').post('/api/auth/login', json=ADMIN).status_code == 429
	reply = _browser().get('/api/auth')
	assert "frame-ancestors 'none'" in reply.headers['content-security-policy']
	assert reply.headers['x-content-type-options'] == 'nosniff'
	assert _browser().get('/openapi.json').status_code == 404


def test_access_log_hides_login_callback_codes() -> None:
	"""접속 로그에 ChatGPT 로그인 code 가 남지 않아요."""
	record = logging.LogRecord(
		'uvicorn.access',
		logging.INFO,
		'',
		0,
		'%s - "%s %s HTTP/%s" %d',
		('1.2.3.4:5', 'GET', '/auth/callback?code=secret&state=s', '1.1', 200),
		None,
	)
	assert api._hide_callback_query(record)
	assert 'secret' not in record.getMessage()


def test_ended_jobs_can_be_retried_and_their_records_deleted_by_owner_or_admin(
	data_root: Path,
) -> None:
	"""실패 · 중지 작업은 다시 줄 세우고, 기록 · 로그는 관리자나 시작한 사람만 지워요."""
	auth.add_user(ADMIN['name'], ADMIN['password'], 'admin')
	auth.add_user(MEMBER['name'], MEMBER['password'], 'member')
	auth.add_user('lee', 'other member pw', 'member')
	admin, kim = _signed_in(ADMIN), _signed_in(MEMBER, '192.168.0.7')
	lee = _signed_in({'name': 'lee', 'password': 'other member pw'}, '192.168.0.8')
	first = kim.post('/api/jobs', json={'kind': 'draft', 'input': {}}).json()['job']
	assert kim.post(f'/api/jobs/{first}/retry').status_code == 400
	assert kim.post(f'/api/jobs/{first}/cancel').json()['canceled'] is True
	again = kim.post(f'/api/jobs/{first}/retry').json()
	assert again['from'] == first and again['job'] != first
	assert admin.get(f'/api/jobs/{again["job"]}').json()['created_by'] == 'kim'
	log = data_root / 'logs' / 'jobs' / f'{first}.log'
	log.parent.mkdir(parents=True, exist_ok=True)
	log.write_text('old log')
	assert lee.delete(f'/api/jobs/{first}').status_code == 403
	assert kim.delete(f'/api/jobs/{again["job"]}').status_code == 400
	assert kim.delete(f'/api/jobs/{first}').json() == {'deleted': first}
	assert not log.exists() and admin.get(f'/api/jobs/{first}').status_code == 404
	with connect() as conn:
		row = conn.execute(
			"INSERT INTO job (kind, input, resource, status) VALUES ('evaluate', %s, 'gpu',"
			" 'failed') RETURNING id",
			(Jsonb({'evalset': 'eval-v1', 'rulebook': 'v1', 'split': 'test', 'model': 'a/b'}),),
		).fetchone()
	assert row is not None
	assert admin.post(f'/api/jobs/{row["id"]}/retry').status_code == 400
	assert admin.delete(f'/api/jobs/{row["id"]}').status_code == 200
	assert admin.post('/api/jobs/999999/retry').status_code == 404
