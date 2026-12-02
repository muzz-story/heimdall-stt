"""10단계 테스트: 스튜디오가 heimdall-serve 를 띄우고, 화면의 바로 테스트를 그 서버로 넘겨요.

서빙은 CT2 폴더만 읽는 따로 된 프로세스라 코어 · 데이터 작업처럼 명령으로 띄워요. 화면에서 넣은
키(HF_TOKEN)를 환경변수로 넘겨서 화자 분리(--diarize)도 띄울 수 있어요. 용어 사전(term_list)은
DB 에 두고, 바로 테스트 때 hotwords 로 넘겨요.
"""

import atexit
import os
import subprocess
import sys
import threading
import time
from dataclasses import dataclass
from typing import Annotated, Final, Literal

import httpx
from fastapi import APIRouter, Form, UploadFile
from fastapi import Path as UrlPath
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from heimdall.core.config import data_path
from heimdall.core.i18n import t
from heimdall.studio.db import connect
from heimdall.studio.settings import key_env, studio_language

SERVE: Final = (sys.executable, '-m', 'heimdall.serve')
"""서빙 명령."""

PORT: Final = 8500
"""서빙 포트 (스튜디오 API 는 8400)."""

URL: Final = f'http://127.0.0.1:{PORT}'
"""스튜디오가 띄운 서빙 주소. 이 PC 에서만 열어요."""

SERVE_TOKEN_ENV: Final = 'HEIMDALL_SERVE_TOKEN'
"""서빙 접속 토큰 환경변수. 있으면 서빙이 요구해서 같이 넘겨요."""

MAX_TERMS: Final = 100
"""용어 사전 최대 개수. 너무 많으면 엉뚱한 곳에도 그 낱말이 나와요."""

TRANSCRIBE_TIMEOUT: Final = 600.0
"""바로 테스트 한 번을 기다리는 시간(초). CPU 로 긴 파일을 받아쓸 수 있어요."""


@dataclass
class _Server:
	"""스튜디오가 띄운 서빙 프로세스와 띄운 옵션."""

	proc: subprocess.Popen[bytes] | None = None
	diarize: bool = False
	device: str = 'cpu'


_server = _Server()
_lock = threading.Lock()


def _headers() -> dict[str, str]:
	"""서빙 접속 토큰이 있으면 같이 보내요."""
	token = os.environ.get(SERVE_TOKEN_ENV)
	return {'Authorization': f'Bearer {token}'} if token else {}


def _models() -> list[dict] | None:
	"""서빙이 답하면 모델 목록, 안 뜨면 None 이에요."""
	try:
		reply = httpx.get(f'{URL}/v1/models', headers=_headers(), timeout=1)
	except httpx.HTTPError:
		return None
	return reply.json() if reply.is_success else None


def _last_error() -> str:
	"""서빙 로그의 마지막 줄이에요. 띄우다 멈추면 서빙이 이유를 한 줄로 남겨요."""
	path = data_path('logs/serve.log')
	lines = path.read_text('utf-8', errors='replace').splitlines() if path.exists() else []
	return next((line for line in reversed(lines) if line.strip()), '서빙이 멈췄어요')


def server_status() -> dict:
	"""서빙 상태예요.

	Returns:
		state(stopped · starting · running · failed), 스튜디오가 띄웠는지(managed), 화자 분리 ·
		장치, 모델 목록, 멈춘 이유(error).
	"""
	proc = _server.proc
	code = proc.poll() if proc else None
	models = _models()
	managed = proc is not None and code is None
	if managed:
		state = 'running' if models is not None else 'starting'
	elif models is not None:
		# 스튜디오를 다시 띄웠거나 직접 띄운 서버도 답하면 쓰지만, 끄거나 옵션을 알 수는 없어요
		state = 'running'
	else:
		state = 'failed' if code else 'stopped'
	return {
		'state': state,
		'managed': managed,
		'diarize': _server.diarize if managed else None,
		'device': _server.device if managed else None,
		'models': models or [],
		'error': _last_error() if state == 'failed' else None,
		'url': URL,
	}


def start_server(diarize: bool, device: str = 'cpu') -> dict:
	"""데이터 폴더의 models/ 로 서빙을 띄워요. 뜨는 데 시간이 걸려서 기다리지 않고 바로 돌아와요.

	Args:
		diarize: 화자 분리도 올릴지.
		device: cpu 또는 cuda.

	Returns:
		띄운 뒤 상태 (보통 starting).

	Raises:
		FileExistsError: 이미 떠 있을 때.
	"""
	with _lock:
		if (_server.proc and _server.proc.poll() is None) or _models() is not None:
			raise FileExistsError(
				t(f'{URL} 에 서빙이 이미 떠 있어요', f'Serving is already running at {URL}')
			)
		argv = [*SERVE, str(data_path('models')), '--device', device, '--port', str(PORT)]
		log = data_path('logs/serve.log')
		log.parent.mkdir(parents=True, exist_ok=True)
		with log.open('wb') as out:
			_server.proc = subprocess.Popen(
				[*argv, *(['--diarize'] if diarize else [])],
				stdout=out,
				stderr=subprocess.STDOUT,
				# 버퍼 없이 써야 멈춘 이유(stderr)가 라이브러리 안내문(stdout) 뒤, 로그 끝에 남아요
				env={**key_env(), 'PYTHONUNBUFFERED': '1'},
			)
		_server.diarize = diarize
		_server.device = device
	return server_status()


@atexit.register
def stop_server() -> dict:
	"""스튜디오가 띄운 서빙을 꺼요. 스튜디오 API 가 끝날 때도 불러요.

	Returns:
		끈 뒤 상태.
	"""
	with _lock:
		proc, _server.proc = _server.proc, None
	if proc and proc.poll() is None:
		proc.terminate()
		try:
			proc.wait(10)
		except subprocess.TimeoutExpired:
			proc.kill()
	return server_status()


def list_terms() -> list[str]:
	"""용어 사전이에요 (넣은 순서)."""
	with connect() as conn:
		rows = conn.execute('SELECT term FROM term_list ORDER BY created, term').fetchall()
	return [row['term'] for row in rows]


router = APIRouter(prefix='/api')
"""서빙 · 용어 사전 엔드포인트 묶음."""

TermPath = Annotated[str, UrlPath(min_length=1, max_length=50)]
"""주소에 들어가는 용어."""


class StartRequest(BaseModel):
	"""서빙 띄우기 옵션."""

	diarize: bool = False
	device: Literal['cpu', 'cuda'] = 'cpu'


class TermInput(BaseModel):
	"""용어 사전에 넣을 낱말."""

	term: str


@router.get('/serve')
def get_server() -> dict:
	"""서빙 상태 (화면이 몇 초마다 불러요)."""
	return server_status()


@router.post('/serve/start')
def post_start(body: StartRequest) -> dict:
	"""서빙을 띄워요."""
	return start_server(body.diarize, body.device)


@router.post('/serve/stop')
def post_stop() -> dict:
	"""스튜디오가 띄운 서빙을 꺼요."""
	return stop_server()


@router.post('/serve/transcribe', response_model=None)
def transcribe(
	file: UploadFile,
	model: Annotated[str | None, Form()] = None,
	diarize: Annotated[bool, Form()] = False,
) -> dict | JSONResponse:
	"""받은 음성을 서빙 /v1/transcribe 로 넘겨요. 용어 사전을 hotwords 로 같이 넘겨요.

	Returns:
		서빙 결과 + 넣은 용어(hotwords) + 걸린 시간(seconds). 서빙이 거절하면 그 상태 · 이유예요.
	"""
	terms = list_terms()
	data = {'diarize': str(diarize).lower(), 'language': studio_language()}
	data |= {'model': model} if model else {}
	if terms:
		data['hotwords'] = ' '.join(terms)
	upload = {'file': (file.filename or 'audio', file.file, file.content_type or 'audio/wav')}
	began = time.perf_counter()
	try:
		reply = httpx.post(
			f'{URL}/v1/transcribe',
			files=upload,
			data=data,
			headers=_headers(),
			# 서빙이 꺼져 있으면 WSL mirrored 에서는 거절 대신 답이 없어서, 연결만 짧게 기다려요
			timeout=httpx.Timeout(TRANSCRIBE_TIMEOUT, connect=3.0),
		)
	except (httpx.ConnectError, httpx.ConnectTimeout):
		return JSONResponse(
			{'error': t('API 서버를 먼저 시작해 주세요', 'Start the API server first')},
			status_code=409,
		)
	body = reply.json()
	if not reply.is_success:
		return JSONResponse(
			{'error': body.get('detail', t('받아쓰지 못했어요', "Couldn't transcribe"))},
			reply.status_code,
		)
	return {**body, 'hotwords': terms, 'seconds': round(time.perf_counter() - began, 2)}


@router.get('/terms')
def get_terms() -> list[str]:
	"""용어 사전."""
	return list_terms()


@router.post('/terms')
def add_term(body: TermInput) -> list[str]:
	"""용어를 하나 넣어요. 이미 있으면 그대로예요.

	Raises:
		ValueError: 비었거나 너무 길거나, 사전이 가득 찼을 때.
	"""
	term = ' '.join(body.term.split())
	if not 0 < len(term) <= 50:
		raise ValueError(t('용어는 50자 이하로 넣어 주세요', 'Terms can be 50 characters at most'))
	with connect() as conn:
		count = conn.execute('SELECT count(*) AS n FROM term_list').fetchone()
		if count and count['n'] >= MAX_TERMS:
			raise ValueError(
				t(f'용어는 {MAX_TERMS}개까지 넣을 수 있어요', f'Up to {MAX_TERMS} terms')
			)
		conn.execute('INSERT INTO term_list (term) VALUES (%s) ON CONFLICT DO NOTHING', (term,))
	return list_terms()


@router.delete('/terms/{term}')
def delete_term(term: TermPath) -> list[str]:
	"""용어를 하나 빼요."""
	with connect() as conn:
		conn.execute('DELETE FROM term_list WHERE term = %s', (term,))
	return list_terms()
