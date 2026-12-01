"""화자 분리: pyannote community-1 로 누가 언제 말했는지 찾아요.

선택 설치예요 (`pip install heimdall-serve[diarize]`, torch 가 같이 깔려요). 모델은 허깅페이스에서
이용 조건에 동의해야 받을 수 있어서, HF_TOKEN 환경변수에 그 계정의 토큰을 넣어 둬요.
가중치는 CC-BY-4.0 이라 공개할 때 출처를 적어요.
"""

import os
import threading
from collections.abc import Callable, Sequence
from dataclasses import dataclass
from typing import Final

import numpy as np

PIPELINE: Final = 'pyannote/speaker-diarization-community-1'
"""허깅페이스의 화자 분리 파이프라인."""

HF_TOKEN_ENV: Final = 'HF_TOKEN'
"""파이프라인을 받을 때 쓰는 허깅페이스 토큰 환경변수."""

SAMPLE_RATE: Final = 16000
"""받아쓰기와 같은 16kHz 모노 음성을 넘겨요."""


@dataclass(frozen=True)
class Turn:
	"""한 화자가 말한 구간 (초 단위)."""

	start: float
	end: float
	speaker: str


Diarizer = Callable[[np.ndarray], list[Turn]]
"""16kHz 모노 음성을 받아 화자 구간을 돌려주는 함수."""


def speaker_of(start: float, end: float, turns: Sequence[Turn]) -> str | None:
	"""한 낱말 구간의 화자예요.

	Args:
		start: 낱말 시작(초).
		end: 낱말 끝(초).
		turns: 화자 구간들.

	Returns:
		가장 많이 겹치는 화자. 겹치는 구간이 없으면 가장 가까운 구간의 화자, 구간이 없으면 None.
	"""
	if not turns:
		return None

	def overlap(turn: Turn) -> float:
		return min(end, turn.end) - max(start, turn.start)

	best = max(turns, key=overlap)
	if overlap(best) > 0:
		return best.speaker
	middle = (start + end) / 2
	return min(turns, key=lambda turn: abs((turn.start + turn.end) / 2 - middle)).speaker


def load_pyannote(device: str = 'cpu') -> Diarizer:
	"""pyannote 파이프라인을 올려요.

	Args:
		device: cpu 또는 cuda.

	Returns:
		화자 분리 함수. 요청이 동시에 와도 한 번에 하나씩 돌려요.

	Raises:
		RuntimeError: 선택 설치를 안 했거나, 모델을 받지 못했을 때 (토큰 · 이용 조건 동의).
	"""
	try:
		import torch
		from pyannote.audio import Pipeline
	except ImportError as error:
		raise RuntimeError(
			'화자 분리를 쓰려면 pip install "heimdall-serve[diarize]" 로 설치해 주세요'
		) from error
	failed = (
		f'{PIPELINE} 를 받지 못했어요. 허깅페이스에서 이용 조건에 동의하고'
		f' {HF_TOKEN_ENV} 환경변수에 토큰을 넣어 주세요'
	)
	try:
		pipeline = Pipeline.from_pretrained(PIPELINE, token=os.environ.get(HF_TOKEN_ENV))
	except OSError as error:
		raise RuntimeError(failed) from error
	if pipeline is None:
		raise RuntimeError(failed)
	pipeline.to(torch.device(device))
	lock = threading.Lock()

	def diarize(audio: np.ndarray) -> list[Turn]:
		waveform = torch.from_numpy(audio).unsqueeze(0)
		with lock:
			output = pipeline({'waveform': waveform, 'sample_rate': SAMPLE_RATE})
		# 겹쳐 말한 곳도 한 화자로 정한 결과라 받아쓰기 낱말 시간과 맞추기 쉬워요
		return [
			Turn(turn.start, turn.end, str(speaker))
			# pyannote 타입 힌트는 옛 반환형(Iterator)이라 4.x 의 DiarizeOutput 을 몰라요
			for turn, speaker in output.exclusive_speaker_diarization  # pyright: ignore[reportAttributeAccessIssue]
		]

	return diarize
