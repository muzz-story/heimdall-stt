"""처음부터 다시 테스트: 데이터 · 기록 · 로그는 지우고 계정 · 설정은 남겨요 (관리자만)."""

from pathlib import Path

from fastapi.testclient import TestClient

from heimdall.data.records import AudioFile, ClipRecord, add_audio
from heimdall.studio import auth
from heimdall.studio.api import app
from heimdall.studio.db import connect
from heimdall.studio.reset import TRASH

ADMIN = {'name': 'boss', 'password': 'correct horse battery'}
"""테스트 관리자."""

MEMBER = {'name': 'kim', 'password': 'member password 1'}
"""테스트 사용자."""


def _login(user: dict) -> TestClient:
	"""로그인한 브라우저예요."""
	client = TestClient(app, base_url='http://127.0.0.1:8400', client=('127.0.0.1', 50000))
	assert client.post('/api/auth/login', json=user).status_code == 200
	return client


def _fill(root: Path) -> None:
	"""클립 · 작업 · 용어 · 화면 설정 · 데이터 폴더 · 로그를 채워 둬요."""
	clip = ClipRecord(
		clip='clips/a-1.wav', text='네', speaker='s', source='pub-set', audio='a', start=0, end=1
	)
	add_audio(AudioFile(id='a', source='pub-set', origin='x', sha256='a', seconds=1.0), [clip])
	with connect() as conn:
		conn.execute("INSERT INTO job (kind, input, resource) VALUES ('draft', '{}', 'gpu')")
		conn.execute("INSERT INTO term_list (term) VALUES ('하임달')")
		conn.execute("INSERT INTO setting (name, value) VALUES ('assistant', '{}')")
	for name, text in {
		'clips/a-1.wav': 'wav',
		'rulebooks/v1.yaml': 'rules: []',
		'sources.yaml': 'pub-set: {}',
		'logs/api.log': 'old line',
		'logs/api.log.2026-11-30': 'older',
		'logs/jobs/1.log': 'job log',
	}.items():
		(root / name).parent.mkdir(parents=True, exist_ok=True)
		(root / name).write_text(text)


def test_reset_wipes_data_and_keeps_settings(data_root: Path) -> None:
	"""관리자가 '초기화' 를 적으면 데이터 · 작업 · 로그를 비우고, 계정 · 용어 · 규칙서는 남아요."""
	auth.add_user(ADMIN['name'], ADMIN['password'], 'admin')
	auth.add_user(MEMBER['name'], MEMBER['password'], 'member')
	_fill(data_root)
	assert _login(MEMBER).post('/api/reset', json={'confirm': '초기화'}).status_code == 403
	admin = _login(ADMIN)
	preview = admin.get('/api/reset').json()
	assert preview['rows']['clip'] == 1 and preview['rows']['job'] == 1
	assert preview['folders'] == ['clips', 'sources.yaml'] and preview['blocked'] is None
	assert admin.post('/api/reset', json={'confirm': '네'}).status_code == 400

	done = admin.post('/api/reset', json={'confirm': '초기화'}).json()

	assert done['rows']['source'] == 3 and done['folders'] == ['clips', 'sources.yaml']
	assert admin.get('/api/reset').json()['rows'] == {
		**dict.fromkeys(done['rows'], 0),
		'audit_log': 1,
	}
	left = {path.name for path in data_root.iterdir() if not path.name.startswith(TRASH)}
	assert left == {'rulebooks', 'logs'}
	assert [path.name for path in (data_root / 'logs').iterdir()] == ['api.log']
	assert (data_root / 'logs/api.log').read_text() == ''
	with connect() as conn:
		users = [row['name'] for row in conn.execute('SELECT name FROM app_user ORDER BY id')]
		terms = conn.execute('SELECT term FROM term_list').fetchall()
		audit = conn.execute('SELECT action, actor FROM audit_log').fetchall()
	assert users == ['boss', 'kim'] and len(terms) == 1
	assert [(row['action'], row['actor']) for row in audit] == [('POST /api/reset', 'boss')]
	assert admin.get('/api/auth').status_code == 200


def test_reset_waits_for_running_jobs(data_root: Path) -> None:
	"""작업이 돌고 있으면 초기화하지 않고 무엇이 도는지 알려줘요."""
	_fill(data_root)
	with connect() as conn:
		conn.execute("UPDATE job SET status = 'running'")
	client = TestClient(app, base_url='http://127.0.0.1:8400', client=('127.0.0.1', 50000))
	reply = client.post('/api/reset', json={'confirm': '초기화'})
	assert reply.status_code == 400 and '#1' in reply.json()['error']
	assert (data_root / 'clips/a-1.wav').exists()
