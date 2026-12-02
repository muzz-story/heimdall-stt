"""설정(외부 서비스 키) · 서빙 띄우기 · 용어 사전 테스트."""

import os
import stat
import time
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from heimdall.studio import serving, settings
from heimdall.studio.api import app

client = TestClient(app, base_url='http://127.0.0.1:8400', client=('127.0.0.1', 50000))
"""테스트용 API 클라이언트."""


@pytest.fixture
def keys_file(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
	"""키 파일을 임시 폴더로 바꾸고, 같은 이름 환경변수를 비워요."""
	path = tmp_path / 'config' / '.env'
	monkeypatch.setattr(settings, 'KEYS_FILE', path)
	monkeypatch.delenv('HF_TOKEN', raising=False)
	# 허깅페이스에 묻지 않고, hf_ok 만 맞는 토큰으로 쳐요
	fake = settings.Key(
		('허깅페이스 토큰', 'Hugging Face token'),
		'u',
		('x', 'x'),
		check=lambda value: [{'ok': value == 'hf_ok'}],
	)
	monkeypatch.setitem(settings.KEYS, 'HF_TOKEN', fake)
	return path


def test_keys_are_saved_but_never_returned(
	keys_file: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
	"""넣은 키는 이 사용자만 읽는 파일에 남고, API 는 넣었는지만 알려줘요."""
	assert client.get('/api/settings/keys').json()[0]['source'] is None
	saved = client.put('/api/settings/keys/HF_TOKEN', json={'value': ' hf_ok '})
	assert saved.json()['source'] == 'file'
	assert saved.json()['checks'] == [{'ok': True}]
	assert 'hf_ok' not in client.get('/api/settings/keys').text
	assert keys_file.read_text('utf-8') == 'HF_TOKEN=hf_ok\n'
	if os.name == 'posix':
		assert stat.S_IMODE(keys_file.stat().st_mode) == 0o600
	assert settings.key_env()['HF_TOKEN'] == 'hf_ok'
	monkeypatch.setenv('HF_TOKEN', 'hf_env')  # 이미 있는 환경변수가 먼저예요
	assert settings.key_env()['HF_TOKEN'] == 'hf_env'
	assert client.get('/api/settings/keys').json()[0]['source'] == 'env'
	assert client.post('/api/settings/keys/HF_TOKEN/check').json()['checks'] == [{'ok': False}]
	monkeypatch.delenv('HF_TOKEN')
	assert client.delete('/api/settings/keys/HF_TOKEN').json()['source'] is None
	assert 'HF_TOKEN' not in settings.read_keys()


def test_rejects_unknown_keys_and_bad_values(keys_file: Path) -> None:
	"""모르는 키 404, 공백 · 줄바꿈이 든 값 400 이에요 (.env 줄을 깨뜨리지 못하게)."""
	assert client.put('/api/settings/keys/PATH', json={'value': 'x'}).status_code == 404
	bad = client.put('/api/settings/keys/HF_TOKEN', json={'value': 'a\nPATH=/tmp'})
	assert bad.status_code == 400
	assert not keys_file.exists()
	assert client.post('/api/settings/keys/HF_TOKEN/check').status_code == 404


def test_terms_and_transcribe_without_server(
	data_root: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
	"""용어는 공백을 정리해 한 번씩만 넣고, 서빙이 안 떠 있으면 바로 테스트가 409 예요."""
	monkeypatch.setattr(serving, 'URL', 'http://127.0.0.1:9')
	client.post('/api/terms', json={'term': ' 깃허브   액션 '})
	assert client.post('/api/terms', json={'term': 'LoRA'}).json() == ['깃허브 액션', 'LoRA']
	assert client.post('/api/terms', json={'term': 'LoRA'}).json() == ['깃허브 액션', 'LoRA']
	assert client.post('/api/terms', json={'term': ' '}).status_code == 400
	assert client.delete('/api/terms/LoRA').json() == ['깃허브 액션']
	reply = client.post('/api/serve/transcribe', files={'file': ('a.wav', b'x')})
	assert reply.status_code == 409
	assert client.get('/api/serve').json()['state'] == 'stopped'


def test_server_that_fails_to_start_shows_why(
	data_root: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
	"""모델이 없어 서빙이 멈추면 failed 와 서빙이 남긴 이유를 보여줘요."""
	monkeypatch.setattr(serving, 'URL', 'http://127.0.0.1:9')
	(data_root / 'models').mkdir()
	assert client.post('/api/serve/start', json={}).json()['state'] in ('starting', 'failed')
	deadline = time.monotonic() + 60
	while (status := client.get('/api/serve').json())['state'] == 'starting':
		assert time.monotonic() < deadline
		time.sleep(0.2)
	assert status['state'] == 'failed'
	assert '찾지 못했어요' in status['error']
	assert client.post('/api/serve/stop').json()['state'] == 'stopped'
