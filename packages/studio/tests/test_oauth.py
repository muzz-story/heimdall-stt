"""ChatGPT 로그인(OpenAI Sign in with ChatGPT) 테스트: 가짜 OpenAI 엔드포인트로 처음부터 끝까지."""

import base64
import hashlib
import json
import os
import time
from pathlib import Path
from types import SimpleNamespace
from urllib.parse import parse_qs, urlparse

import pytest
from fastapi.testclient import TestClient

from heimdall.studio import oauth
from heimdall.studio.api import app

client = TestClient(app, base_url='http://127.0.0.1:8400', client=('127.0.0.1', 50000))
"""테스트용 API 클라이언트."""

DISCOVERY = {
	'authorization_endpoint': 'https://auth.example/authorize',
	'token_endpoint': 'https://auth.example/token',
	'revocation_endpoint': 'https://auth.example/revoke',
}
"""가짜 OpenID 설정."""


def _jwt(claims: dict) -> str:
	"""서명 없는 가짜 ID 토큰이에요 (스튜디오는 TLS 로 직접 받은 토큰의 서명을 보지 않아요)."""
	body = base64.urlsafe_b64encode(json.dumps(claims).encode()).rstrip(b'=').decode()
	return f'e30.{body}.sig'


class FakeOpenAI:
	"""토큰 · 취소 요청을 기록하고, 줄 세운 답을 차례로 돌려주는 가짜 OpenAI 예요."""

	def __init__(self) -> None:
		"""요청 기록과 답 줄이 비어 있어요."""
		self.posts: list[tuple[str, dict]] = []
		self.replies: list[SimpleNamespace] = []

	def post(self, url: str, data: dict, timeout: float) -> SimpleNamespace:
		"""httpx.post 대신 불려요. 줄 세운 답이 없으면 빈 200 이에요."""
		self.posts.append((url, data))
		return self.replies.pop(0) if self.replies else SimpleNamespace(status_code=200, headers={})

	def reply(self, status: int, body: dict) -> None:
		"""다음 요청에 돌려줄 JSON 답을 줄 세워요."""
		self.replies.append(
			SimpleNamespace(
				status_code=status, headers={'content-type': 'application/json'}, json=lambda: body
			)
		)


@pytest.fixture
def fake_openai(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> FakeOpenAI:
	"""토큰 파일을 임시 폴더로 옮기고 OpenAI 를 가짜로 바꿔요."""
	fake = FakeOpenAI()
	monkeypatch.setattr(oauth, 'TOKENS_FILE', tmp_path / 'openai-oauth.json')
	monkeypatch.setattr(oauth, '_discovery', lambda: DISCOVERY)
	monkeypatch.setattr(oauth.httpx, 'post', fake.post)
	return fake


def _sign_in(fake_openai: FakeOpenAI) -> dict:
	"""로그인 시작 → OpenAI 가 돌려보냄 → 토큰 교환까지 해요."""
	start = client.get('/api/assistant/openai/login', follow_redirects=False)
	assert start.status_code == 307
	query = parse_qs(urlparse(start.headers['location']).query)
	state = query['state'][0]
	nonce = oauth._pending[state].nonce
	tokens = {
		'access_token': 'at-1',
		'refresh_token': 'rt-1',
		'id_token': _jwt({'iss': oauth.ISSUER, 'aud': 'oaiapp_1', 'nonce': nonce, 'email': 'me@x'}),
		'expires_in': 3600,
		'scope': oauth.SCOPES,
	}
	fake_openai.reply(200, tokens)
	done = client.get(f'/auth/callback?state={state}&code=c1&client_id=oaiapp_1')
	assert done.status_code == 200, done.text
	return {key: values[0] for key, values in query.items()}


def test_first_sign_in_registers_and_stores_tokens(fake_openai: FakeOpenAI) -> None:
	"""처음에는 dynamic_agent_client 로 등록하고, 토큰을 600 파일에 두고, 키는 돌려주지 않아요."""
	query = _sign_in(fake_openai)
	assert query['client_id'] == 'dynamic_agent_client'
	assert query['agent_name_hint'] == oauth.APP_NAME
	assert query['ext_agent_host_id'].startswith('urn:uuid:')
	assert query['redirect_uri'].startswith('http://127.0.0.1:') and query['redirect_uri'].endswith(
		'/auth/callback'
	)
	assert (query['code_challenge_method'], query['resource']) == ('S256', oauth.RESOURCE)
	url, form = fake_openai.posts[0]
	assert url == DISCOVERY['token_endpoint']
	assert form['client_id'] == 'oaiapp_1' and form['redirect_uri'] == query['redirect_uri']
	challenge = base64.urlsafe_b64encode(hashlib.sha256(form['code_verifier'].encode()).digest())
	assert challenge.rstrip(b'=').decode() == query['code_challenge']
	assert oauth.status() == {'signed_in': True, 'plan': True, 'email': 'me@x'}
	if os.name == 'posix':
		assert oauth.TOKENS_FILE.stat().st_mode & 0o777 == 0o600
	assert oauth.access_token() == 'at-1'

	again = client.get('/api/assistant/openai/login', follow_redirects=False)
	second = parse_qs(urlparse(again.headers['location']).query)
	assert second['client_id'] == ['oaiapp_1'] and 'agent_name_hint' not in second
	assert second['ext_agent_host_id'] == [query['ext_agent_host_id']]  # 호스트 id 는 그대로
	assert 'id_token_hint' in second


def test_refresh_rotates_and_relogin_errors_clear(fake_openai: FakeOpenAI) -> None:
	"""만료가 가까우면 새로 고치고(토큰이 바뀌어요), 다시 로그인해야 하는 오류면 토큰을 지워요."""
	_sign_in(fake_openai)
	data = json.loads(oauth.TOKENS_FILE.read_text('utf-8'))
	oauth._save({**data, 'expires_at': time.time()})
	fake_openai.reply(200, {'access_token': 'at-2', 'refresh_token': 'rt-2', 'expires_in': 3600})
	assert oauth.access_token() == 'at-2'
	assert fake_openai.posts[-1][1]['grant_type'] == 'refresh_token'
	assert fake_openai.posts[-1][1]['refresh_token'] == 'rt-1'
	assert json.loads(oauth.TOKENS_FILE.read_text('utf-8'))['refresh_token'] == 'rt-2'

	oauth._save({**json.loads(oauth.TOKENS_FILE.read_text('utf-8')), 'expires_at': 0})
	fake_openai.reply(400, {'error': 'refresh_token_reused'})
	with pytest.raises(oauth.SignInError, match='다시 로그인'):
		oauth.access_token()
	kept = json.loads(oauth.TOKENS_FILE.read_text('utf-8'))
	assert set(kept) == {'host_id', 'client_id'}


def test_bad_callbacks_and_logout(fake_openai: FakeOpenAI) -> None:
	"""모르는 state · 취소한 로그인은 거절하고, 로그아웃은 취소 요청을 보낸 뒤 토큰을 지워요."""
	assert client.get('/auth/callback?state=nope&code=c&client_id=x').status_code == 400
	assert client.get('/auth/callback?error=access_denied&state=s').status_code == 400
	# 주소에 심은 스크립트는 글자로만 보이고, 페이지는 스크립트를 막아요
	page = client.get('/auth/callback', params={'error': '<script>alert(1)</script>'})
	assert '<script>' not in page.text and '&lt;script&gt;' in page.text
	assert "default-src 'none'" in page.headers['content-security-policy']
	_sign_in(fake_openai)
	assert client.post('/api/assistant/openai/logout').json()['signed_in'] is False
	url, form = fake_openai.posts[-1]
	assert url == DISCOVERY['revocation_endpoint']
	assert (form['token'], form['token_type_hint']) == ('rt-1', 'refresh_token')


def test_id_token_must_match_the_sign_in(fake_openai: FakeOpenAI) -> None:
	"""ID 토큰의 nonce 가 이 로그인 것이 아니면 저장하지 않아요."""
	start = client.get('/api/assistant/openai/login', follow_redirects=False)
	state = parse_qs(urlparse(start.headers['location']).query)['state'][0]
	wrong = _jwt({'iss': oauth.ISSUER, 'aud': 'oaiapp_1', 'nonce': 'other'})
	fake_openai.reply(200, {'access_token': 'a', 'refresh_token': 'r', 'id_token': wrong})
	assert client.get(f'/auth/callback?state={state}&code=c&client_id=oaiapp_1').status_code == 400
	assert oauth.status()['signed_in'] is False
