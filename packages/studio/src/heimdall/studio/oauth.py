"""OpenAI "Sign in with ChatGPT" (로컬 오픈소스 앱용): ChatGPT 플랜으로 도우미를 쓰는 OAuth.

API 키 대신 브라우저에서 ChatGPT 계정으로 승인하면, 받은 토큰으로 Responses API 를 불러요
(사용량은 API 계정이 아니라 ChatGPT Plus · Pro 플랜에서 나가요).
흐름: PKCE + 127.0.0.1 루프백 콜백(스튜디오 API 의 `/auth/callback`) → 토큰 교환 →
`~/.config/heimdall/openai-oauth.json` (600) 에 저장 → 만료 전에 새로 고침.
엔드포인트는 OpenAI 의 OpenID 설정 문서에서 읽어요.
토큰은 API 가 돌려주지 않고 로그에 남기지 않아요.
"""

import base64
import contextlib
import hashlib
import json
import os
import secrets
import threading
import time
import uuid
from dataclasses import dataclass
from html import escape
from typing import Final
from urllib.parse import urlencode

import httpx
from fastapi import APIRouter, Depends, Request
from fastapi.responses import HTMLResponse, RedirectResponse, Response

from heimdall.core.i18n import t
from heimdall.studio.audit import record
from heimdall.studio.auth import client_address, require_admin
from heimdall.studio.settings import KEYS_FILE

ISSUER: Final = 'https://auth.openai.com'
"""OpenAI 계정 로그인 발급자."""

RESOURCE: Final = 'https://api.openai.com/v1'
"""토큰을 쓸 곳. 권한 요청 · 교환 · 새로 고침에 같이 보내요."""

SCOPES: Final = 'openid profile email offline_access resource.invoke chatgpt.tokens.use.direct'
"""플랜 사용까지 받는 범위. chatgpt.tokens.use.direct 가 있어야 추론을 플랜으로 불러요."""

PLAN_SCOPE: Final = 'chatgpt.tokens.use.direct'
"""승인된 범위에 이게 있어야 플랜으로 추론할 수 있어요."""

APP_NAME: Final = 'Heimdall STT Studio'
"""처음 등록할 때 보내는 앱 이름 (agent_name_hint)."""

CALLBACK_PATH: Final = '/auth/callback'
"""루프백 콜백 경로. 포트만 바뀔 수 있고 경로는 늘 같아야 해요."""

TOKENS_FILE: Final = KEYS_FILE.parent / 'openai-oauth.json'
"""토큰 · 발급받은 client_id · 호스트 id 를 두는 파일 (이 사용자만 읽고 쓰기)."""

PENDING_SECONDS: Final = 600
"""로그인을 시작한 뒤 콜백을 기다리는 시간."""

REFRESH_MARGIN: Final = 120
"""만료 몇 초 전에 새로 고칠지."""

RELOGIN_ERRORS: Final = frozenset(
	{
		'invalid_grant',
		'invalid_refresh_token',
		'token_expired',
		'refresh_token_expired',
		'refresh_token_invalidated',
		'refresh_token_reused',
	}
)
"""이 오류면 토큰을 지우고 다시 로그인해요."""


class SignInError(Exception):
	"""로그인 · 새로 고침이 실패했어요. 다시 로그인해야 할 때가 많아요."""


@dataclass
class Pending:
	"""시작한 로그인 하나 (콜백을 기다리는 중)."""

	verifier: str
	nonce: str
	redirect_uri: str
	client_id: str
	started: float


_pending: dict[str, Pending] = {}
_lock = threading.Lock()


def _discovery() -> dict:
	"""OpenAI 의 OpenID 설정 (권한 · 토큰 · 취소 엔드포인트)."""
	reply = httpx.get(f'{ISSUER}/.well-known/openid-configuration', timeout=15)
	reply.raise_for_status()
	return reply.json()


def _load() -> dict:
	"""저장한 토큰 파일이에요. 없으면 빈 사전이에요."""
	if not TOKENS_FILE.exists():
		return {}
	return json.loads(TOKENS_FILE.read_text('utf-8'))


def _save(data: dict) -> None:
	"""토큰 파일을 이 사용자만 읽을 수 있게 통째로 다시 써요."""
	TOKENS_FILE.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
	temp = TOKENS_FILE.with_suffix('.tmp')
	fd = os.open(temp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
	with os.fdopen(fd, 'w', encoding='utf-8') as out:
		json.dump(data, out)
	temp.replace(TOKENS_FILE)


def _host_id(data: dict) -> str:
	"""이 PC 의 고정 호스트 id 예요. 처음 로그인 전에 만들어 계속 써요 (urn:uuid 형식)."""
	return data.get('host_id') or f'urn:uuid:{uuid.uuid4()}'


def status() -> dict:
	"""로그인했는지 · 플랜 사용 권한이 있는지예요. 토큰은 돌려주지 않아요."""
	data = _load()
	signed_in = bool(data.get('refresh_token'))
	plan = PLAN_SCOPE in str(data.get('scope', '')).split()
	return {'signed_in': signed_in, 'plan': plan, 'email': data.get('email', '')}


def login_url(redirect_uri: str) -> str:
	"""로그인을 시작해요: PKCE · state · nonce 를 만들고 권한 요청 주소를 돌려줘요.

	Args:
		redirect_uri: 127.0.0.1 루프백 콜백 주소.
	"""
	data = _load()
	host = _host_id(data)
	if not data.get('host_id'):
		_save({**data, 'host_id': host})
	issued = data.get('client_id', '')
	verifier = secrets.token_urlsafe(64)
	challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b'=')
	state, nonce = secrets.token_urlsafe(32), secrets.token_urlsafe(32)
	params = {
		'response_type': 'code',
		'client_id': issued or 'dynamic_agent_client',
		'redirect_uri': redirect_uri,
		'scope': SCOPES,
		'resource': RESOURCE,
		'state': state,
		'nonce': nonce,
		'code_challenge': challenge.decode(),
		'code_challenge_method': 'S256',
		'ext_agent_host_id': host,
	}
	# 처음 등록할 때만 앱 이름을, 다시 승인할 때는 남겨 둔 ID 토큰을 보내요
	if issued and data.get('id_token'):
		params['id_token_hint'] = data['id_token']
	elif not issued:
		params['agent_name_hint'] = APP_NAME
	with _lock:
		now = time.time()
		for key in [key for key, p in _pending.items() if now - p.started > PENDING_SECONDS]:
			del _pending[key]
		_pending[state] = Pending(verifier, nonce, redirect_uri, issued, now)
	return f'{_discovery()["authorization_endpoint"]}?{urlencode(params)}'


def _claims(id_token: str) -> dict:
	"""ID 토큰의 내용(payload)이에요."""
	payload = id_token.split('.')[1]
	return json.loads(base64.urlsafe_b64decode(payload + '=' * (-len(payload) % 4)))


def _check_id_token(id_token: str, client_id: str, nonce: str) -> dict:
	"""ID 토큰의 발급자 · 받는 쪽 · nonce 를 확인해요.

	Raises:
		SignInError: 맞지 않을 때.
	"""
	# shortcut: 서명은 확인하지 않아요. 토큰 엔드포인트와 TLS 로 직접 받아서 OIDC Core 3.1.3.7 이
	# 허용하는 경우예요. ID 토큰을 다른 곳에서 받게 되면 JWKS 로 서명을 확인해요
	claims = _claims(id_token)
	audience = claims.get('aud')
	audiences = audience if isinstance(audience, list) else [audience]
	if claims.get('iss') != ISSUER or client_id not in audiences or claims.get('nonce') != nonce:
		raise SignInError(
			t(
				'ID 토큰이 이 로그인과 맞지 않아요. 다시 로그인해 주세요',
				"The ID token doesn't match this sign-in. Sign in again",
			)
		)
	return claims


def _token_request(form: dict) -> dict:
	"""토큰 엔드포인트에 요청해요.

	Raises:
		SignInError: 실패했을 때 (다시 로그인해야 하는 오류면 저장한 토큰을 지워요).
	"""
	reply = httpx.post(_discovery()['token_endpoint'], data=form, timeout=30)
	if reply.status_code == httpx.codes.OK:
		return reply.json()
	error = (
		reply.json().get('error', '')
		if reply.headers.get('content-type', '').startswith('application/json')
		else ''
	)
	if error in RELOGIN_ERRORS:
		data = _load()
		_save({key: data[key] for key in ('host_id', 'client_id') if key in data})
	raise SignInError(
		t(
			'ChatGPT 로그인이 끝났어요. 설정에서 다시 로그인해 주세요 '
			f'({error or reply.status_code})',
			'The ChatGPT sign-in expired. Sign in again in Settings '
			f'({error or reply.status_code})',
		)
	)


def finish(state: str, code: str, client_id: str) -> dict:
	"""콜백에서 받은 code 를 토큰으로 바꿔 저장해요.

	Args:
		state: 시작할 때 만든 state.
		code: 권한 코드.
		client_id: 처음 등록이면 콜백으로 받은 발급 client_id, 아니면 저장한 것.

	Returns:
		로그인 상태.

	Raises:
		SignInError: 모르는 state 이거나 교환 · 확인이 실패했을 때.
	"""
	with _lock:
		pending = _pending.pop(state, None)
	if pending is None or time.time() - pending.started > PENDING_SECONDS:
		raise SignInError(
			t(
				'로그인 요청이 맞지 않거나 너무 오래됐어요. 설정에서 다시 시작해 주세요',
				'The sign-in request is wrong or too old. Start again in Settings',
			)
		)
	issued = pending.client_id or client_id
	if not issued:
		raise SignInError(
			t(
				'OpenAI 가 client_id 를 주지 않았어요. 다시 시작해 주세요',
				"OpenAI didn't return a client_id. Start again",
			)
		)
	tokens = _token_request(
		{
			'grant_type': 'authorization_code',
			'client_id': issued,
			'code': code,
			'code_verifier': pending.verifier,
			'redirect_uri': pending.redirect_uri,
			'resource': RESOURCE,
		}
	)
	claims = _check_id_token(tokens.get('id_token', ''), issued, pending.nonce)
	_store(_load(), issued, tokens, claims.get('email', ''))
	return status()


def _store(data: dict, client_id: str, tokens: dict, email: str) -> None:
	"""받은 토큰을 파일에 남겨요. 새로 고침 토큰은 돌 때마다 바뀌어서 늘 새 값으로 바꿔요."""
	_save(
		{
			**data,
			'client_id': client_id,
			'access_token': tokens['access_token'],
			'refresh_token': tokens.get('refresh_token') or data.get('refresh_token', ''),
			'id_token': tokens.get('id_token') or data.get('id_token', ''),
			'scope': tokens.get('scope') or data.get('scope', ''),
			'expires_at': time.time() + float(tokens.get('expires_in', 3600)),
			'email': email or data.get('email', ''),
		}
	)


def access_token() -> str:
	"""추론에 쓸 액세스 토큰이에요. 만료가 가까우면 새로 고쳐요 (한 번에 하나만).

	Raises:
		SignInError: 로그인하지 않았거나, 플랜 권한이 없거나, 새로 고침이 실패했을 때.
	"""
	with _lock:
		data = _load()
		if not data.get('refresh_token'):
			raise SignInError(
				t('설정에서 ChatGPT 로 로그인해 주세요', 'Sign in with ChatGPT in Settings')
			)
		if PLAN_SCOPE not in str(data.get('scope', '')).split():
			raise SignInError(
				t(
					'ChatGPT 플랜 사용을 승인하지 않았어요. 다시 로그인해 승인해 주세요',
					'ChatGPT plan use was not approved. Sign in again and approve it',
				)
			)
		if time.time() < float(data.get('expires_at', 0)) - REFRESH_MARGIN:
			return data['access_token']
		tokens = _token_request(
			{
				'grant_type': 'refresh_token',
				'client_id': data['client_id'],
				'refresh_token': data['refresh_token'],
				'resource': RESOURCE,
			}
		)
		_store(data, data['client_id'], tokens, '')
		return tokens['access_token']


def logout() -> dict:
	"""새로 고침 토큰을 취소하고 이 PC 의 토큰을 지워요. 호스트 id · client_id 는 남겨요."""
	data = _load()
	if data.get('refresh_token'):
		# 취소가 실패해도 지우는 건 계속해요. ChatGPT 설정에서 앱 연결을 끊으면 돼요
		with contextlib.suppress(httpx.HTTPError):
			httpx.post(
				_discovery()['revocation_endpoint'],
				data={
					'token': data['refresh_token'],
					'token_type_hint': 'refresh_token',
					'client_id': data.get('client_id', ''),
				},
				timeout=15,
			)
	_save({key: data[key] for key in ('host_id', 'client_id') if key in data})
	return status()


router = APIRouter()
"""로그인 시작 · 콜백 · 로그아웃 엔드포인트. 콜백은 /api 밖이라 접속 토큰 대신 state 로 지켜요."""


@router.get('/api/assistant/openai/login', dependencies=[Depends(require_admin)])
def start_login(request: Request) -> Response:
	"""ChatGPT 로그인 페이지로 보내요. 콜백은 이 API 가 실제로 듣는 127.0.0.1 포트예요."""
	server = request.scope.get('server') or ('127.0.0.1', 8400)
	try:
		# --tls 로 띄웠으면 이 포트는 https 로만 들어요
		callback = f'{request.url.scheme}://127.0.0.1:{server[1]}{CALLBACK_PATH}'
		return RedirectResponse(login_url(callback))
	except httpx.HTTPError as e:
		body = (
			f'OpenAI 로그인 주소를 읽지 못했어요. 인터넷 연결을 확인해 주세요 ({type(e).__name__})'
		)
		return _page('로그인을 시작하지 못했어요', body, 502)


PAGE: Final = """<!doctype html><meta charset="utf-8"><title>Heimdall · ChatGPT 로그인</title>
<body style="font-family:sans-serif;padding:40px"><h1>{title}</h1><p>{body}</p></body>"""
"""콜백 뒤에 보여줄 짧은 안내 페이지."""


def _page(title: str, body: str, status_code: int = 200) -> HTMLResponse:
	"""안내 페이지예요. 주소에서 온 글자를 그대로 넣지 않고, 스크립트도 막아요 (XSS)."""
	html = PAGE.format(title=escape(title), body=escape(body))
	return HTMLResponse(
		html,
		status_code=status_code,
		headers={'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'"},
	)


@router.get(CALLBACK_PATH)
def callback(
	request: Request, state: str = '', code: str = '', client_id: str = '', error: str = ''
) -> HTMLResponse:
	"""OpenAI 가 돌려보낸 곳이에요. state 를 확인하고 토큰으로 바꿔 저장해요. 감사 기록도 남겨요."""
	page = _callback_page(state, code, client_id, error)
	# /api 밖이라 미들웨어가 남기지 않아서 여기서 남겨요 (code · state 는 빼요)
	record('GET /auth/callback', actor=None, ip=client_address(request), status=page.status_code)
	return page


def _callback_page(state: str, code: str, client_id: str, error: str) -> HTMLResponse:
	"""콜백을 처리하고 보여줄 안내 페이지예요."""
	if error or not code:
		with _lock:
			_pending.pop(state, None)
		body = f'로그인을 취소했거나 실패했어요 ({error or "code 없음"}). 이 창을 닫아요.'
		return _page('로그인하지 못했어요', body, 400)
	try:
		done = finish(state, code, client_id)
	except (SignInError, httpx.HTTPError, KeyError, ValueError) as e:
		return _page('로그인하지 못했어요', str(e), 400)
	note = (
		'' if done['plan'] else ' 다만 ChatGPT 플랜 사용을 승인하지 않아서 도우미를 쓸 수 없어요.'
	)
	body = f'이 창을 닫고 스튜디오 설정 화면으로 돌아가요.{note}'
	return _page('ChatGPT 로그인됐어요', body)


@router.post('/api/assistant/openai/logout', dependencies=[Depends(require_admin)])
def post_logout() -> dict:
	"""로그아웃해요."""
	return logout()
