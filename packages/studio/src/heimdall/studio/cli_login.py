"""도우미 OAuth 로그인을 화면에서 끝내요 (Claude · Gemini): 공급자 CLI 를 브라우저 없이 띄워요.

스튜디오가 `ant auth login --no-browser` · `gcloud auth application-default login
--no-launch-browser` 를 실행해 권한 주소를 화면에 넘기고, 사용자가 브라우저에서 승인한 뒤 받은
코드를 화면에 붙여 넣으면 CLI 에 넘겨요. 그래서 브라우저는 화면을 연 PC 어디든 돼요
(Windows 에서 WSL 의 스튜디오를 써도, Mac 에서도). 로그인 정보는 각 CLI 가 자기 저장소에
두고(ant: `~/.config/anthropic` · gcloud: `~/.config/gcloud`), 스튜디오는 코드를 로그에 남기지
않아요. 다시 로그인하면 CLI 가 저장한 것을 바꿔요.
"""

import re
import shutil
import subprocess
import threading
import time
from dataclasses import dataclass, field
from typing import Final, Literal

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from heimdall.core.i18n import t
from heimdall.studio.auth import require_admin

Provider = Literal['anthropic', 'gemini']
"""CLI 로 로그인하는 공급자."""

COMMANDS: Final[dict[str, tuple[str, ...]]] = {
	'anthropic': ('ant', 'auth', 'login', '--no-browser'),
	'gemini': ('gcloud', 'auth', 'application-default', 'login', '--no-launch-browser'),
}
"""공급자 → 브라우저를 띄우지 않고 주소를 찍은 뒤 코드를 기다리는 로그인 명령."""

INSTALL: Final = {
	'anthropic': (
		'ant 명령이 없어요. 스튜디오 API 가 도는 곳에 설치해요'
		' (Mac: brew install anthropics/tap/ant · Linux · WSL: README 참고)',
		'No ant command. Install it where the studio API runs'
		' (Mac: brew install anthropics/tap/ant · Linux, WSL: see the README)',
	),
	'gemini': (
		'gcloud 명령이 없어요. 스튜디오 API 가 도는 곳에 Google Cloud CLI 를 설치해요'
		' (WSL 에는 Linux 용)',
		'No gcloud command. Install the Google Cloud CLI where the studio API runs'
		' (the Linux one in WSL)',
	),
}
"""명령이 없을 때 알려줄 말."""

URL: Final = re.compile(r'https://\S+(?=\s)')
"""CLI 가 찍은 권한 주소. 뒤에 공백이 와야 다 읽은 주소예요."""

URL_SECONDS: Final = 30
"""권한 주소가 나오기를 기다리는 시간."""

FINISH_SECONDS: Final = 60
"""코드를 넘긴 뒤 CLI 가 끝나기를 기다리는 시간."""

PENDING_SECONDS: Final = 600
"""코드를 기다리는 시간. 지나면 CLI 를 끝내요."""


class LoginError(ValueError):
	"""로그인을 시작하거나 끝내지 못했어요. 화면에 그대로 보여줘요 (400)."""


@dataclass
class _Run:
	"""코드를 기다리는 로그인 CLI 하나."""

	proc: subprocess.Popen[bytes]
	text: str = ''
	url: str = ''
	found: threading.Event = field(default_factory=threading.Event)
	started: float = field(default_factory=time.time)


_runs: dict[str, _Run] = {}
_lock = threading.Lock()


def _command(provider: str) -> list[str]:
	"""실행할 로그인 명령이에요.

	Raises:
		LoginError: 명령이 없을 때.
	"""
	name, *args = COMMANDS[provider]
	path = shutil.which(name)
	# WSL 에서 찾은 Windows 쪽 gcloud(/mnt/c/…)는 아주 느리고, 로그인 정보도 엉뚱한 곳에 둬요
	if not path or path.startswith('/mnt/'):
		raise LoginError(t(*INSTALL[provider]))
	return [path, *args]


def _read(run: _Run) -> None:
	"""CLI 출력을 모으고 권한 주소가 나오면 알려요 (별도 스레드)."""
	stream = run.proc.stdout
	assert stream is not None
	while chunk := stream.read1(4096):  # type: ignore[attr-defined]
		run.text += chunk.decode('utf-8', 'replace')
		if not run.url and (match := URL.search(run.text)):
			run.url = match.group()
			run.found.set()
	run.found.set()


def _stop(run: _Run) -> None:
	"""CLI 를 끝내요 (이미 끝났으면 그대로예요)."""
	if run.proc.poll() is None:
		run.proc.kill()
		run.proc.wait()


def _expire(provider: str, run: _Run) -> None:
	"""코드를 너무 오래 기다린 로그인을 끝내요."""
	with _lock:
		if _runs.get(provider) is run:
			del _runs[provider]
	_stop(run)


def _last_line(text: str) -> str:
	"""CLI 출력의 마지막 줄이에요 (실패 이유를 보여줄 때)."""
	lines = [line.strip() for line in text.splitlines() if line.strip()]
	return lines[-1][:300] if lines else '출력 없음'


def start(provider: str) -> str:
	"""로그인 CLI 를 띄우고 권한 주소를 돌려줘요. 기다리던 로그인이 있으면 끝내고 새로 해요.

	Raises:
		LoginError: 명령이 없거나, 주소가 나오지 않았을 때.
	"""
	command = _command(provider)
	with _lock:
		old = _runs.pop(provider, None)
	if old:
		_stop(old)
	proc = subprocess.Popen(
		command, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.STDOUT
	)
	run = _Run(proc)
	threading.Thread(target=_read, args=(run,), daemon=True).start()
	if not run.found.wait(URL_SECONDS) or not run.url:
		_stop(run)
		raise LoginError(
			t(
				f'로그인 주소가 나오지 않았어요: {_last_line(run.text)}',
				f'No sign-in address came out: {_last_line(run.text)}',
			)
		)
	with _lock:
		_runs[provider] = run
	timer = threading.Timer(PENDING_SECONDS, _expire, args=(provider, run))
	timer.daemon = True
	timer.start()
	return run.url


def finish(provider: str, code: str) -> None:
	"""브라우저에서 받은 코드를 CLI 에 넘기고 끝나기를 기다려요.

	Raises:
		LoginError: 기다리는 로그인이 없거나, CLI 가 실패했을 때.
	"""
	with _lock:
		run = _runs.pop(provider, None)
	if run is None or run.proc.poll() is not None:
		raise LoginError(
			t(
				'기다리는 로그인이 없어요. 로그인을 다시 시작해 주세요',
				'No sign-in is waiting. Start signing in again',
			)
		)
	stdin = run.proc.stdin
	assert stdin is not None
	try:
		stdin.write(f'{code}\n'.encode())
		stdin.close()
		run.proc.wait(FINISH_SECONDS)
	except (OSError, subprocess.TimeoutExpired) as e:
		_stop(run)
		raise LoginError(
			t(
				'로그인을 끝내지 못했어요. 다시 시작해 주세요',
				"Couldn't finish signing in. Start again",
			)
		) from e
	if run.proc.returncode != 0:
		raise LoginError(
			t(
				f'로그인하지 못했어요: {_last_line(run.text)}',
				f"Couldn't sign in: {_last_line(run.text)}",
			)
		)


router = APIRouter(prefix='/api/assistant', dependencies=[Depends(require_admin)])
"""CLI 로그인 시작 · 코드 넘기기 엔드포인트 (관리자만)."""


class CodeRequest(BaseModel):
	"""브라우저에서 받은 코드. 공백 · 줄바꿈이 없어야 CLI 입력 한 줄이 돼요."""

	code: str = Field(min_length=1, max_length=4000, pattern=r'^\S+$')


@router.post('/{provider}/login')
def post_login(provider: Provider) -> dict:
	"""로그인을 시작해요. 화면이 돌려받은 주소를 새 창으로 열어요."""
	return {'url': start(provider)}


@router.post('/{provider}/login/code')
def post_code(provider: Provider, body: CodeRequest) -> dict:
	"""받은 코드로 로그인을 끝내요."""
	finish(provider, body.code)
	return {'ok': True}
