"""서빙 API (/v1): CT2 로 변환한 모델로 음성 파일을 받아써요.

스튜디오 · DB 없이 모델 폴더만 있으면 떠요. 모델을 쓰는 쪽이 폴더째 다른 서버로 가져가도 돼요.
화자 분리(diarize)는 선택 설치한 pyannote 를 띄울 때 넘겨받아 낱말마다 화자를 붙여요.
HEIMDALL_SERVE_TOKEN 이 있으면 모든 /v1 요청에 `Authorization: Bearer <토큰>` 을 요구해요.
"""

import os
import secrets
import threading
from collections.abc import Awaitable, Callable, Iterable, Sequence
from pathlib import Path
from typing import Annotated, BinaryIO, Final, Protocol

import numpy as np
from av.error import FFmpegError
from fastapi import FastAPI, Form, HTTPException, Request, Response, UploadFile
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from heimdall.serve import __version__
from heimdall.serve.diarize import SAMPLE_RATE, Diarizer, Turn, speaker_of

TOKEN_ENV: Final = 'HEIMDALL_SERVE_TOKEN'
"""바깥에 열 때 쓰는 접속 토큰 환경변수."""


class _Word(Protocol):
	"""faster-whisper 가 돌려주는 낱말에서 쓰는 값."""

	start: float
	end: float
	word: str


class _Segment(Protocol):
	"""faster-whisper 가 돌려주는 구간에서 쓰는 값."""

	start: float
	end: float
	text: str

	@property
	def words(self) -> Sequence[_Word] | None:
		"""낱말별 시간 (word_timestamps 를 켰을 때만)."""
		...


class _Info(Protocol):
	"""faster-whisper 가 돌려주는 음성 정보에서 쓰는 값."""

	language: str
	duration: float


class Recognizer(Protocol):
	"""받아쓰기 모델 (faster-whisper WhisperModel 과 같은 꼴)."""

	def transcribe(
		self,
		audio: np.ndarray,
		*,
		language: str,
		hotwords: str | None,
		vad_filter: bool,
		word_timestamps: bool,
	) -> tuple[Iterable[_Segment], _Info]:
		"""음성을 받아써요."""
		...


Loader = Callable[[Path], Recognizer]
"""모델 폴더를 받아 받아쓰기 모델을 만드는 함수."""


class Segment(BaseModel):
	"""말한 구간 하나 (초 단위). speaker 는 화자 분리를 켰을 때만 있어요."""

	start: float
	end: float
	text: str
	speaker: str | None = None


class Transcript(BaseModel):
	"""받아쓰기 결과.

	Attributes:
		model: 쓴 모델 이름.
		language: 인식 언어 코드.
		duration: 음성 길이(초).
		text: 구간을 이어 붙인 전체 문장.
		segments: 말한 구간들.
	"""

	model: str
	language: str
	duration: float
	text: str
	segments: list[Segment]


def find_models(root: Path) -> dict[str, Path]:
	"""CT2 모델 폴더(model.bin 이 있는 폴더)를 찾아요.

	Args:
		root: CT2 폴더 하나, 또는 CT2 폴더들이 든 폴더 (스튜디오 데이터 폴더의 models/).

	Returns:
		폴더 이름 → 경로. 이름 순이에요.
	"""
	if (root / 'model.bin').is_file():
		return {root.name: root}
	return {path.name: path for path in sorted(root.iterdir()) if (path / 'model.bin').is_file()}


class _Models:
	"""처음 부를 때 모델을 올리고 계속 메모리에 둬요."""

	def __init__(self, paths: dict[str, Path], load: Loader) -> None:
		self.paths = paths
		self._load = load
		self._loaded: dict[str, Recognizer] = {}
		self._lock = threading.Lock()

	def get(self, name: str) -> Recognizer:
		"""이름으로 모델을 돌려줘요. 요청이 동시에 와도 한 번만 올려요."""
		with self._lock:
			if name not in self._loaded:
				self._loaded[name] = self._load(self.paths[name])
			return self._loaded[name]


async def _check_token(
	request: Request, call_next: Callable[[Request], Awaitable[Response]]
) -> Response:
	"""접속 토큰이 정해져 있으면 요청마다 확인해요."""
	token = os.environ.get(TOKEN_ENV)
	header = request.headers.get('authorization', '')
	if token and not secrets.compare_digest(header, f'Bearer {token}'):
		return JSONResponse({'error': '접속 토큰이 맞지 않아요'}, status_code=401)
	return await call_next(request)


def _decode(file: BinaryIO) -> np.ndarray:
	"""올린 파일을 16kHz 모노로 읽어요. 읽을 수 없는 음성이면 400 이에요."""
	from faster_whisper.audio import decode_audio

	try:
		audio = decode_audio(file, sampling_rate=SAMPLE_RATE)
	except FFmpegError as error:
		raise HTTPException(400, f'음성 파일을 읽을 수 없어요: {error}') from error
	# split_stereo 를 안 켜면 늘 배열 하나예요 (튜플은 split_stereo=True 일 때만)
	assert isinstance(audio, np.ndarray)
	return audio


def by_speaker(piece: _Segment, turns: Sequence[Turn]) -> list[Segment]:
	"""받아쓴 구간을 낱말마다 화자를 붙여, 화자가 바뀌는 곳에서 나눠요.

	Args:
		piece: 낱말 시간이 있는 받아쓰기 구간.
		turns: 화자 구간들.

	Returns:
		같은 화자가 이어 말한 낱말끼리 묶은 구간들.
	"""
	groups: list[Segment] = []
	for word in piece.words or []:
		speaker = speaker_of(word.start, word.end, turns)
		if groups and groups[-1].speaker == speaker:
			groups[-1].end = word.end
			groups[-1].text += word.word
		else:
			groups.append(Segment(start=word.start, end=word.end, text=word.word, speaker=speaker))
	for group in groups:
		group.text = group.text.strip()
	return groups


def _run(
	recognizer: Recognizer,
	audio: np.ndarray,
	language: str,
	hotwords: str | None,
	turns: list[Turn] | None,
) -> tuple[list[Segment], _Info]:
	"""받아쓰고 구간을 끝까지 읽어요. turns 가 있으면 화자가 바뀌는 곳에서 구간을 나눠요."""
	# 긴 파일에서 말 없는 곳의 환각을 줄이려고 VAD 로 말한 곳만 받아써요
	pieces, info = recognizer.transcribe(
		audio,
		language=language,
		hotwords=hotwords or None,
		vad_filter=True,
		word_timestamps=turns is not None,
	)
	segments: list[Segment] = []
	for piece in pieces:
		if turns is None:
			segments.append(Segment(start=piece.start, end=piece.end, text=piece.text.strip()))
		else:
			segments.extend(by_speaker(piece, turns))
	return segments, info


def create_app(
	paths: dict[str, Path],
	load: Loader,
	default: str | None = None,
	diarizer: Diarizer | None = None,
) -> FastAPI:
	"""서빙 앱을 만들어요.

	Args:
		paths: 모델 이름 → CT2 폴더.
		load: 모델 폴더로 받아쓰기 모델을 만드는 함수.
		default: model 을 안 주면 쓸 모델. 없으면 이름 순 첫 모델이에요.
		diarizer: 화자 분리 함수. 없으면 diarize 요청을 400 으로 거절해요.

	Returns:
		FastAPI 앱.

	Raises:
		ValueError: 모델이 없거나 default 가 목록에 없을 때.
	"""
	if not paths:
		raise ValueError('CT2 모델 폴더(model.bin 이 있는 폴더)를 찾지 못했어요')
	default = default or next(iter(paths))
	if default not in paths:
		raise ValueError(f'{default} 모델이 없어요. 있는 모델: {", ".join(paths)}')
	models = _Models(paths, load)
	app = FastAPI(title='Heimdall 서빙 API', version=__version__)
	app.middleware('http')(_check_token)

	@app.get('/v1/models')
	def list_models() -> list[dict]:
		"""쓸 수 있는 모델이에요. default 가 model 을 안 줄 때 쓰는 모델이에요."""
		return [{'name': name, 'default': name == default} for name in paths]

	@app.post('/v1/transcribe')
	def transcribe(
		file: UploadFile,
		model: Annotated[str | None, Form()] = None,
		hotwords: Annotated[str | None, Form()] = None,
		language: Annotated[str, Form()] = 'ko',
		diarize: Annotated[bool, Form()] = False,
	) -> Transcript:
		"""음성 파일을 받아써요. hotwords 는 잘 나와야 하는 용어를 띄어 쓴 목록이에요."""
		name = model or default
		if name not in paths:
			raise HTTPException(404, f'{name} 모델이 없어요. GET /v1/models 로 목록을 봐요')
		if diarize and diarizer is None:
			raise HTTPException(
				400, '이 서버는 화자 분리 없이 떴어요. --diarize 로 다시 띄워 주세요'
			)
		audio = _decode(file.file)
		turns = diarizer(audio) if diarize and diarizer else None
		segments, info = _run(models.get(name), audio, language, hotwords, turns)
		text = ' '.join(segment.text for segment in segments if segment.text)
		return Transcript(
			model=name, language=info.language, duration=info.duration, text=text, segments=segments
		)

	return app


def load_ct2(path: Path, device: str = 'cpu') -> Recognizer:
	"""CT2 폴더로 faster-whisper 모델을 올려요.

	Args:
		path: CT2 변환 폴더.
		device: cpu 또는 cuda.

	Returns:
		받아쓰기 모델. 변환할 때 정한 양자화(int8 · float16)를 그대로 써요.
	"""
	from faster_whisper import WhisperModel

	return WhisperModel(str(path), device=device, compute_type='default')
