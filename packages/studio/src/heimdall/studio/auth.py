"""스튜디오 로그인: 사용자 계정(관리자 · 사용자)과 세션 쿠키예요.

계정은 DB `app_user` 에 이름 · 역할 · scrypt 비밀번호 해시로 두고, 세션은 `session` 테이블에 쿠키
토큰의 SHA-256 만 남겨요. 화면은 HttpOnly · SameSite=Strict 쿠키로 로그인 상태를 보내서
자바스크립트가 세션을 읽지 못해요.

- 계정이 하나도 없으면 이 PC(루프백)에서만 열리고, 첫 관리자는 이 PC 에서만 만들어요. 이때 Host 가
  루프백 이름이 아니거나(DNS 리바인딩) 다른 사이트 페이지가 보낸 요청(CSRF)도 막아요.
- 계정이 생기면 이 PC 에서도 모든 `/api` 요청에 로그인이 필요해요.
- 관리자만: 사용자 관리 · 외부 서비스 키 · 도우미 설정과 공급자 로그인 (`require_admin`).
- 스크립트 · curl 은 `HEIMDALL_TOKEN` 을 `Authorization: Bearer` 로 보내고, 관리자로 쳐요.
- 비밀번호를 잊으면 스튜디오가 도는 PC 에서 `heimdall-studio user password <아이디>`.
"""

import base64
import hashlib
import ipaddress
import os
import re
import secrets
import threading
import time
from dataclasses import dataclass
from typing import Final, Literal
from urllib.parse import urlsplit

import psycopg
from fastapi import APIRouter, Depends, Request, Response
from fastapi.responses import JSONResponse
from psycopg.rows import DictRow
from psycopg.types.json import Jsonb
from pydantic import BaseModel, Field

from heimdall.core.i18n import t
from heimdall.studio.db import connect, note

TOKEN_ENV: Final = 'HEIMDALL_TOKEN'
"""스크립트용 접속 토큰 환경변수."""

LOCAL_NAMES: Final = frozenset({'localhost', '127.0.0.1', '::1'})
"""이 PC 를 가리키는 Host 이름."""

COOKIE: Final = 'heimdall_session'
"""세션 쿠키 이름 (http 로 연 이 PC 에서만)."""

SECURE_COOKIE: Final = '__Host-heimdall_session'
"""https 세션 쿠키 이름. __Host- 라서 같은 도메인의 다른 서브도메인이 덮어쓸 수 없어요."""

SESSION_DAYS: Final = 30
"""로그인을 유지하는 날 수."""

MIN_LENGTH: Final = 10
"""비밀번호 최소 길이."""

NAME_PATTERN: Final = r'^[a-z0-9][a-z0-9._-]{1,31}$'
"""사용자 이름: 영어 소문자 · 숫자 · . _ - (2~32자)."""

SCRYPT: Final = {'n': 2**15, 'r': 8, 'p': 1}
"""scrypt 비용 (메모리 약 32MB · 한 번에 0.1초 안팎)."""

FAIL_LIMIT: Final = 5
"""잠그기 전까지 틀릴 수 있는 횟수 (접속 주소마다)."""

NAME_FAIL_LIMIT: Final = 10
"""한 계정 이름에 여러 주소에서 틀릴 수 있는 횟수 (나눠서 맞히기 막기)."""

FAIL_KEYS_MAX: Final = 10_000
"""틀린 기록을 들고 있을 주소 · 이름 수. 넘으면 지난 기록을 버려요 (메모리 지키기)."""

LOCK_SECONDS: Final = 60
"""너무 많이 틀리면 잠그는 시간."""

Role = Literal['admin', 'member']
"""역할: 관리자는 사용자 · 키 · 도우미 설정까지, 사용자는 나머지 모든 단계."""

_failures: dict[str, list[float]] = {}
_lock = threading.Lock()


class LoginError(ValueError):
	"""계정을 만들거나 바꾸지 못했어요. 화면에 그대로 보여줘요 (400)."""


@dataclass(frozen=True)
class User:
	"""로그인한 사용자."""

	id: int
	name: str
	role: str


def _hash(password: str, salt: bytes, cost: dict) -> bytes:
	"""비밀번호의 scrypt 해시예요."""
	return hashlib.scrypt(
		password.encode(), salt=salt, n=cost['n'], r=cost['r'], p=cost['p'], maxmem=2**26
	)


def _record(password: str) -> dict:
	"""DB 에 둘 비밀번호 기록이에요 (비용 · 소금 · 해시, 평문 없음).

	Raises:
		LoginError: 너무 짧을 때.
	"""
	if len(password) < MIN_LENGTH:
		raise LoginError(
			t(
				f'비밀번호는 {MIN_LENGTH}자 이상으로 정해 주세요',
				f'Use a password of at least {MIN_LENGTH} characters',
			)
		)
	salt = secrets.token_bytes(16)
	return {
		**SCRYPT,
		'salt': base64.b64encode(salt).decode(),
		'hash': base64.b64encode(_hash(password, salt, SCRYPT)).decode(),
	}


def _matches(record: dict, password: str) -> bool:
	"""비밀번호가 기록과 맞는지예요."""
	actual = _hash(password, base64.b64decode(record['salt']), record)
	return secrets.compare_digest(actual, base64.b64decode(record['hash']))


_DUMMY: Final = {
	**SCRYPT,
	'salt': base64.b64encode(b'0' * 16).decode(),
	'hash': base64.b64encode(b'0' * 64).decode(),
}
"""없는 이름에도 같은 시간을 써서, 걸린 시간으로 이름이 있는지 알 수 없게 해요."""


def has_users() -> bool:
	"""계정이 하나라도 있는지예요."""
	with connect() as conn:
		row = conn.execute('SELECT EXISTS (SELECT 1 FROM app_user) AS any').fetchone()
	return bool(row and row['any'])


def add_user(name: str, password: str, role: Role) -> User:
	"""계정을 만들어요. 같은 이름이 있으면 DB 가 막아요 (409).

	Raises:
		LoginError: 아이디 모양이 맞지 않거나 비밀번호가 짧을 때.
	"""
	if not re.fullmatch(NAME_PATTERN, name):
		raise LoginError(
			t(
				'아이디는 영어 소문자 · 숫자 · . _ - 로 2~32자예요',
				'User names are 2–32 lowercase letters, digits, . _ -',
			)
		)
	with connect() as conn:
		row = conn.execute(
			'INSERT INTO app_user (name, role, password) VALUES (%s, %s, %s)'
			' RETURNING id, name, role',
			(name, role, Jsonb(_record(password))),
		).fetchone()
	assert row is not None
	return User(row['id'], row['name'], row['role'])


def set_password(user_id: int, password: str) -> None:
	"""비밀번호를 바꾸고 그 사용자의 모든 세션을 끝내요.

	Raises:
		LookupError: 없는 사용자일 때.
	"""
	record = Jsonb(_record(password))
	with connect() as conn:
		done = conn.execute('UPDATE app_user SET password = %s WHERE id = %s', (record, user_id))
		if done.rowcount == 0:
			raise LookupError(t(f'사용자 {user_id} 가 없어요', f'No user {user_id}'))
		conn.execute('DELETE FROM session WHERE user_id = %s', (user_id,))


def authenticate(name: str, password: str) -> User | None:
	"""이름 · 비밀번호가 맞으면 사용자예요."""
	with connect() as conn:
		row = conn.execute(
			'SELECT id, name, role, password FROM app_user WHERE name = %s', (name,)
		).fetchone()
		if row is None:
			_matches(_DUMMY, password)
			return None
	if not _matches(row['password'], password):
		return None
	return User(row['id'], row['name'], row['role'])


def _digest(token: str) -> str:
	"""DB 에 남길 세션 토큰의 해시예요 (DB 를 읽어도 쿠키를 만들 수 없게)."""
	return hashlib.sha256(token.encode()).hexdigest()


def new_session(user_id: int) -> str:
	"""세션을 만들고(= 로그인) 쿠키에 넣을 토큰을 돌려줘요. 끝난 세션은 이때 지워요."""
	token = secrets.token_urlsafe(32)
	with connect() as conn:
		conn.execute('DELETE FROM session WHERE expires < now()')
		conn.execute('UPDATE app_user SET last_login = now() WHERE id = %s', (user_id,))
		conn.execute(
			'INSERT INTO session (id, user_id, expires)'
			' VALUES (%s, %s, now() + make_interval(days => %s))',
			(_digest(token), user_id, SESSION_DAYS),
		)
	return token


def session_user(token: str) -> User | None:
	"""쿠키의 세션이 살아 있으면 그 사용자예요."""
	if not token:
		return None
	with connect() as conn:
		row = conn.execute(
			'SELECT u.id, u.name, u.role FROM session s JOIN app_user u ON u.id = s.user_id'
			' WHERE s.id = %s AND s.expires > now()',
			(_digest(token),),
		).fetchone()
	return User(row['id'], row['name'], row['role']) if row else None


def end_session(token: str) -> None:
	"""세션 하나를 끝내요 (로그아웃)."""
	with connect() as conn:
		conn.execute('DELETE FROM session WHERE id = %s', (_digest(token),))


def from_outside(forwarded: str) -> bool:
	"""요청이 다른 PC 에서 왔는지 봐요.

	Args:
		forwarded: 접속 주소들 (쉼표로 이은 X-Forwarded-For 등).

	Returns:
		루프백이 아닌 주소가 하나라도 있으면 True. 읽을 수 없는 주소도 바깥으로 쳐요.
	"""
	for part in filter(None, (item.strip() for item in forwarded.split(','))):
		try:
			address = ipaddress.ip_address(part)
		except ValueError:
			return True
		if isinstance(address, ipaddress.IPv6Address) and address.ipv4_mapped:
			address = address.ipv4_mapped
		if not address.is_loopback:
			return True
	return False


def _hostname(netloc: str) -> str | None:
	"""'localhost:5173' · '[::1]:8400' 같은 주소에서 이름만 꺼내요."""
	return urlsplit(f'//{netloc}').hostname


def is_local(request: Request) -> bool:
	"""이 PC 의 스튜디오 화면이 보낸 요청인지예요.

	접속 주소 · 프록시가 넘긴 주소가 모두 루프백이고, Host 가 루프백 이름이고(다른 이름이
	127.0.0.1 을 가리키게 하는 DNS 리바인딩 막기), 다른 사이트 페이지가 보낸 요청이 아니어야
	해요(CSRF 막기).
	"""
	client = request.client.host if request.client else ''
	if from_outside(f'{client},{request.headers.get("x-forwarded-for", "")}'):
		return False
	if _hostname(request.headers.get('host', '')) not in LOCAL_NAMES:
		return False
	if request.headers.get('sec-fetch-site') == 'cross-site':
		return False
	origin = request.headers.get('origin')
	return origin is None or _hostname(urlsplit(origin).netloc) in LOCAL_NAMES


def identify(request: Request) -> None:
	"""요청한 사람을 `request.state` 에 적어요 (token = 스크립트 토큰, user = 로그인한 사용자)."""
	token = os.environ.get(TOKEN_ENV)
	header = request.headers.get('authorization', '')
	request.state.token = bool(token) and secrets.compare_digest(header, f'Bearer {token}')
	request.state.user = session_user(_session_token(request))


def _session_token(request: Request) -> str:
	"""요청의 세션 토큰이에요 (https 쿠키 먼저)."""
	return request.cookies.get(SECURE_COOKIE) or request.cookies.get(COOKIE, '')


def guard(request: Request) -> Response | None:
	"""/api 요청을 들여보낼지 정해요. 막으면 답, 들여보내면 None 이에요.

	순서: 스크립트 토큰 · 로그인한 사용자면 통과 → 계정이 있으면 401 → 토큰만 정했으면 401 →
	아무것도 없으면 이 PC 에서 온 요청만 (개발 서버를 바깥에 열면 그 프록시로 들어와요).
	"""
	identify(request)
	if request.url.path.startswith('/api/auth') or request.state.token or request.state.user:
		return None
	if has_users():
		return JSONResponse(
			{'error': t('로그인해 주세요', 'Please sign in'), 'login': True}, status_code=401
		)
	if os.environ.get(TOKEN_ENV):
		return JSONResponse(
			{'error': t('접속 토큰이 맞지 않아요', 'The access token is wrong')}, status_code=401
		)
	if not is_local(request):
		message = t(
			'계정이 없을 때는 이 PC 의 스튜디오 화면만 받아요.'
			' 다른 PC 에서 쓰려면 스튜디오가 도는 PC 에서 먼저 관리자 계정을 만들어 주세요',
			'Without accounts the studio only answers this PC.'
			' To use it from another PC, first create an admin account on the PC running the '
			'studio',
		)
		return JSONResponse({'error': message}, status_code=403)
	return None


def actor(request: Request) -> str | None:
	"""작업 · 실험에 남길 이름이에요 (로그인한 사람, 스크립트 토큰은 'token', 계정 없으면 None)."""
	user = current_user(request)
	if user is not None:
		return user.name
	return 'token' if getattr(request.state, 'token', False) else None


def current_user(request: Request) -> User | None:
	"""미들웨어가 적은 로그인한 사용자예요 (토큰 · 계정 없는 모드면 None)."""
	return getattr(request.state, 'user', None)


def require_admin(request: Request) -> None:
	"""관리자만 부르는 곳에 달아요. 스크립트 토큰과, 계정이 없을 때 이 PC 의 요청은 통과해요.

	`/api/auth` 는 guard 가 들여보내서, 계정이 없을 때 바깥 요청은 여기서 막아요.

	Raises:
		PermissionError: 관리자가 아닐 때 (403).
	"""
	if not is_admin(request):
		raise PermissionError(t('관리자만 할 수 있어요', 'Admins only'))


def is_admin(request: Request) -> bool:
	"""관리자 일을 해도 되는 요청이에요: 스크립트 토큰 · 관리자 · 계정이 없을 때 이 PC 의 화면."""
	if getattr(request.state, 'token', False):
		return True
	user = current_user(request)
	if user is not None:
		return user.role == 'admin'
	return not has_users() and is_local(request)


def _forwarded(request: Request, header: str) -> str:
	"""이 PC 의 프록시(Caddy · 개발 서버)가 붙인 X-Forwarded-* 값이에요. 바깥에서 바로 오면 ''.

	프록시는 받은 값 뒤에 덧붙이거나(개발 서버) 새로 써서(Caddy), 마지막 값이 프록시가 본
	연결이에요.
	"""
	peer = request.client.host if request.client else ''
	if from_outside(peer):
		return ''
	return request.headers.get(header, '').rsplit(',', 1)[-1].strip()


def client_address(request: Request) -> str:
	"""틀린 횟수를 셀 접속 주소예요 (믿을 수 있는 프록시가 넘긴 주소 먼저)."""
	forwarded = _forwarded(request, 'x-forwarded-for')
	return forwarded or (request.client.host if request.client else '')


def _locked(key: str, limit: int = FAIL_LIMIT) -> bool:
	"""이 주소 · 이름이 최근에 너무 많이 틀렸는지예요."""
	now = time.time()
	with _lock:
		recent = [at for at in _failures.get(key, []) if now - at < LOCK_SECONDS]
		_failures[key] = recent
		return len(recent) >= limit


def _failed(*keys: str) -> None:
	"""틀린 시도를 기록해요. 기록이 너무 많으면 잠그는 시간이 지난 것부터 버려요."""
	now = time.time()
	with _lock:
		if len(_failures) > FAIL_KEYS_MAX:
			expired = [
				key for key, ats in _failures.items() if not ats or now - ats[-1] >= LOCK_SECONDS
			]
			for key in expired:
				del _failures[key]
		for key in keys:
			_failures.setdefault(key, []).append(now)


def _with_session(user: User, request: Request) -> Response:
	"""새 세션 쿠키를 붙인 답이에요. https 면 (https 프록시 뒤도) Secure 도 붙여요."""
	response = JSONResponse({'user': user.__dict__})
	secure = 'https' in (request.url.scheme, _forwarded(request, 'x-forwarded-proto'))
	response.set_cookie(
		SECURE_COOKIE if secure else COOKIE,
		new_session(user.id),
		max_age=SESSION_DAYS * 86400,
		httponly=True,
		samesite='strict',
		secure=secure,
	)
	return response


def _admins(conn: psycopg.Connection[DictRow], without: int) -> int:
	"""이 사용자를 뺀 관리자 수예요."""
	row = conn.execute(
		"SELECT count(*) AS n FROM app_user WHERE role = 'admin' AND id <> %s", (without,)
	).fetchone()
	return int(row['n']) if row else 0


router = APIRouter(prefix='/api/auth')
"""로그인 · 계정 엔드포인트. 접속 확인에서 빠지고, 각자 확인해요."""


class Credentials(BaseModel):
	"""이름과 비밀번호."""

	name: str = Field(pattern=NAME_PATTERN)
	password: str = Field(min_length=1, max_length=200)


class NewUser(Credentials):
	"""관리자가 만드는 계정."""

	role: Role = 'member'


class PasswordChange(BaseModel):
	"""지금 비밀번호와 새 비밀번호."""

	current: str = Field(min_length=1, max_length=200)
	password: str = Field(min_length=1, max_length=200)


class PasswordReset(BaseModel):
	"""관리자가 정해 주는 새 비밀번호."""

	password: str = Field(min_length=1, max_length=200)


class RoleChange(BaseModel):
	"""바꿀 역할."""

	role: Role


@router.get('')
def get_auth(request: Request) -> dict:
	"""계정이 있는지 · 로그인했는지 · 누구인지 · 이 PC 에서 왔는지예요 (화면이 처음에 봐요)."""
	user = current_user(request)
	return {
		'has_users': has_users(),
		'signed_in': user is not None,
		'user': user.__dict__ if user else None,
		'local': is_local(request),
	}


@router.post('/setup')
def post_setup(body: Credentials, request: Request) -> Response:
	"""첫 관리자 계정을 만들고 로그인해요. 계정이 없을 때, 이 PC 에서만 돼요.

	Raises:
		LoginError: 이미 계정이 있거나, 다른 PC 에서 왔거나, 비밀번호가 짧을 때.
	"""
	note(name=body.name)
	if has_users():
		raise LoginError(
			t(
				'이미 계정이 있어요. 관리자에게 계정을 받아요',
				'Accounts already exist. Ask an admin for one',
			)
		)
	if not is_local(request):
		raise LoginError(
			t(
				'첫 관리자 계정은 스튜디오가 도는 PC 에서 만들어요',
				'Create the first admin on the PC running the studio',
			)
		)
	return _with_session(add_user(body.name, body.password, 'admin'), request)


@router.post('/login')
def post_login(body: Credentials, request: Request) -> Response:
	"""이름 · 비밀번호로 로그인해요. 한 주소에서 1분에 5번 넘게 틀리면 잠시 막아요."""
	note(name=body.name)
	client, name = client_address(request), f'name:{body.name}'
	if _locked(client) or _locked(name, NAME_FAIL_LIMIT):
		return JSONResponse(
			{
				'error': t(
					f'여러 번 틀렸어요. {LOCK_SECONDS}초 뒤에 다시 해 주세요',
					f'Too many failures. Try again in {LOCK_SECONDS} seconds',
				)
			},
			status_code=429,
		)
	user = authenticate(body.name, body.password)
	if user is None:
		_failed(client, name)
		return JSONResponse(
			{'error': t('아이디나 비밀번호가 맞지 않아요', 'Wrong user name or password')},
			status_code=401,
		)
	return _with_session(user, request)


@router.post('/logout')
def post_logout(request: Request) -> Response:
	"""이 기기의 로그인을 끝내요."""
	end_session(_session_token(request))
	response = JSONResponse({'signed_in': False})
	response.delete_cookie(COOKIE, httponly=True, samesite='strict')
	response.delete_cookie(SECURE_COOKIE, httponly=True, samesite='strict', secure=True)
	return response


@router.post('/password')
def post_password(body: PasswordChange, request: Request) -> Response:
	"""내 비밀번호를 바꿔요. 내 다른 기기는 모두 로그아웃되고 이 기기는 새로 로그인돼요."""
	user = current_user(request)
	if user is None:
		return JSONResponse({'error': t('로그인해 주세요', 'Please sign in')}, status_code=401)
	client = client_address(request)
	if _locked(client) or authenticate(user.name, body.current) is None:
		_failed(client)
		return JSONResponse(
			{'error': t('지금 비밀번호가 맞지 않아요', 'The current password is wrong')},
			status_code=400,
		)
	set_password(user.id, body.password)
	return _with_session(user, request)


@router.get('/users', dependencies=[Depends(require_admin)])
def get_users() -> list[dict]:
	"""계정 목록이에요 (비밀번호 기록은 빼요)."""
	with connect() as conn:
		return conn.execute(
			'SELECT id, name, role, created, last_login FROM app_user ORDER BY id'
		).fetchall()


@router.post('/users', dependencies=[Depends(require_admin)])
def post_user(body: NewUser) -> dict:
	"""계정을 만들어요. 처음 비밀번호는 만든 사람이 알려주고, 받은 사람이 바꿔요."""
	return add_user(body.name, body.password, body.role).__dict__


@router.put('/users/{user_id}/role', dependencies=[Depends(require_admin)])
def put_role(user_id: int, body: RoleChange) -> dict:
	"""역할을 바꿔요. 마지막 관리자는 사용자로 바꿀 수 없어요.

	Raises:
		LoginError: 마지막 관리자를 바꾸려 할 때.
		LookupError: 없는 사용자일 때.
	"""
	with connect() as conn:
		if body.role == 'member' and _admins(conn, user_id) == 0:
			raise LoginError(t('관리자가 한 명은 있어야 해요', 'There must be at least one admin'))
		done = conn.execute('UPDATE app_user SET role = %s WHERE id = %s', (body.role, user_id))
	if done.rowcount == 0:
		raise LookupError(t(f'사용자 {user_id} 가 없어요', f'No user {user_id}'))
	return {'id': user_id, 'role': body.role}


@router.put('/users/{user_id}/password', dependencies=[Depends(require_admin)])
def put_user_password(user_id: int, body: PasswordReset) -> dict:
	"""비밀번호를 새로 정해 줘요 (잊었을 때). 그 사용자의 기기는 모두 로그아웃돼요."""
	set_password(user_id, body.password)
	return {'id': user_id}


@router.delete('/users/{user_id}', dependencies=[Depends(require_admin)])
def delete_user(user_id: int, request: Request) -> dict:
	"""계정을 지워요. 나 자신과 마지막 관리자는 지울 수 없어요.

	Raises:
		LoginError: 나 자신이거나 마지막 관리자일 때.
		LookupError: 없는 사용자일 때.
	"""
	me = current_user(request)
	if me is not None and me.id == user_id:
		raise LoginError(t('나 자신은 지울 수 없어요', "You can't delete yourself"))
	with connect() as conn:
		row = conn.execute('SELECT role FROM app_user WHERE id = %s', (user_id,)).fetchone()
		if row is None:
			raise LookupError(t(f'사용자 {user_id} 가 없어요', f'No user {user_id}'))
		if row['role'] == 'admin' and _admins(conn, user_id) == 0:
			raise LoginError(t('관리자가 한 명은 있어야 해요', 'There must be at least one admin'))
		conn.execute('DELETE FROM app_user WHERE id = %s', (user_id,))
	return {'id': user_id}
