"""운영 로그: API 요청 · 오류 · 워커 동작을 데이터 폴더 `logs/<이름>.log` 에 남겨요.

자정마다 새 파일(`api.log.2026-11-30`)로 넘기고 90일이 지난 파일은 지워요. 같은 줄을 표준 오류에도
내서 systemd(journalctl)에서도 봐요. 토큰 · 비밀번호 · 요청 본문 · 주소의 query 는 남기지 않아요.
"""

import logging
import sys
from logging.handlers import TimedRotatingFileHandler
from typing import Final

from heimdall.core.config import data_path
from heimdall.studio.audit import KEEP_DAYS

FORMAT: Final = '%(asctime)s %(levelname)s %(name)s %(message)s'
"""한 줄 모양: 시각 · 수준 · 어디서 · 내용."""


def setup(name: str) -> None:
	"""이 프로세스의 로그를 `logs/<name>.log` 와 표준 오류로 보내요 (api · worker-gpu …).

	Args:
		name: 로그 파일 이름.
	"""
	folder = data_path('logs')
	folder.mkdir(parents=True, exist_ok=True)
	formatter = logging.Formatter(FORMAT)
	file = TimedRotatingFileHandler(
		folder / f'{name}.log', when='midnight', backupCount=KEEP_DAYS, encoding='utf-8'
	)
	stream = logging.StreamHandler(sys.stderr)
	root = logging.getLogger()
	for handler in (file, stream):
		handler.setFormatter(formatter)
		root.addHandler(handler)
	root.setLevel(logging.INFO)
	# httpx 는 INFO 로 요청 주소(query 포함)를 찍어서 경고부터만 남겨요
	for noisy in ('httpx', 'httpcore'):
		logging.getLogger(noisy).setLevel(logging.WARNING)
