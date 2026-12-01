"""화면에서 끝내는 CLI 로그인(ant · gcloud) 테스트: 같은 식으로 묻는 가짜 CLI 로 처음부터 끝까지."""

import sys

import pytest
from fastapi.testclient import TestClient

from heimdall.studio import cli_login
from heimdall.studio.api import app

client = TestClient(app, base_url='http://127.0.0.1:8400', client=('127.0.0.1', 50000))
"""테스트용 API 클라이언트."""

FAKE_CLI = """
import sys
print('Go to the following link in your browser:\\n\\n    https://auth.example/authorize?x=1\\n')
sys.stdout.write('Enter the code: ')
sys.stdout.flush()
code = input()
if code != 'good':
	print('ERROR: invalid code')
	sys.exit(1)
print('Logged in')
"""
"""주소를 찍고 코드 한 줄을 기다리는 가짜 로그인 CLI (good 이면 성공)."""


@pytest.fixture
def fake_cli(monkeypatch: pytest.MonkeyPatch) -> None:
	"""Claude 로그인 명령을 가짜 CLI 로 바꿔요."""
	monkeypatch.setitem(cli_login.COMMANDS, 'anthropic', (sys.executable, '-c', FAKE_CLI))


@pytest.mark.usefixtures('fake_cli')
def test_login_hands_the_url_to_the_screen_and_the_code_to_the_cli() -> None:
	"""주소는 화면으로, 코드는 CLI 로 가요. 끝난 로그인에는 코드를 다시 못 넘겨요."""
	reply = client.post('/api/assistant/anthropic/login')
	assert reply.json() == {'url': 'https://auth.example/authorize?x=1'}
	assert client.post('/api/assistant/anthropic/login/code', json={'code': 'good'}).json() == {
		'ok': True
	}
	again = client.post('/api/assistant/anthropic/login/code', json={'code': 'good'})
	assert again.status_code == 400
	assert '다시 시작' in again.json()['error']


@pytest.mark.usefixtures('fake_cli')
def test_wrong_code_shows_the_cli_error_and_bad_input_never_reaches_it() -> None:
	"""틀린 코드는 CLI 의 오류를 보여주고, 여러 줄 입력 · 모르는 공급자는 받지 않아요."""
	client.post('/api/assistant/anthropic/login')
	# 공백 · 줄바꿈이 있으면 CLI 에 두 줄을 넣을 수 있어서 받지 않아요
	assert (
		client.post('/api/assistant/anthropic/login/code', json={'code': 'a\nb'}).status_code == 422
	)
	wrong = client.post('/api/assistant/anthropic/login/code', json={'code': 'bad'})
	assert wrong.status_code == 400
	assert 'invalid code' in wrong.json()['error']
	assert client.post('/api/assistant/openai/login/code', json={'code': 'x'}).status_code == 422


def test_missing_or_windows_side_cli_says_how_to_install(monkeypatch: pytest.MonkeyPatch) -> None:
	"""명령이 없거나 WSL 에서 Windows 쪽 명령만 있으면 설치 안내를 줘요."""
	monkeypatch.setattr(cli_login.shutil, 'which', lambda _name: None)
	reply = client.post('/api/assistant/gemini/login')
	assert reply.status_code == 400
	assert 'gcloud 명령이 없어요' in reply.json()['error']
	monkeypatch.setattr(cli_login.shutil, 'which', lambda _name: '/mnt/c/Program Files/gcloud')
	assert client.post('/api/assistant/gemini/login').status_code == 400
