"""서빙 API 테스트. 진짜 모델 대신 정해 둔 낱말을 돌려주는 가짜 모델을 써요."""

import io
import wave
from collections.abc import Iterable
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np
import pytest
from fastapi.testclient import TestClient

from heimdall.serve.app import TOKEN_ENV, create_app, find_models
from heimdall.serve.diarize import Turn, speaker_of


@dataclass
class _Word:
	start: float
	end: float
	word: str


@dataclass
class _Piece:
	start: float
	end: float
	text: str
	words: list[_Word] | None = None


@dataclass
class _Info:
	language: str
	duration: float


@dataclass
class _Fake:
	"""받은 값을 기억하고, 낱말 시간이 있는 구간 두 개를 돌려줘요."""

	calls: list[dict] = field(default_factory=list)

	def transcribe(
		self,
		audio: np.ndarray,
		*,
		language: str,
		hotwords: str | None,
		vad_filter: bool,
		word_timestamps: bool,
	) -> tuple[Iterable[_Piece], _Info]:
		self.calls.append({'samples': len(audio), 'hotwords': hotwords, 'words': word_timestamps})
		first = [_Word(0.0, 0.8, ' 안녕하세요.'), _Word(0.9, 1.5, ' 네,')]
		second = [_Word(1.5, 2.2, ' 헤임달'), _Word(2.2, 3.0, '이에요.')]
		pieces = [
			_Piece(0.0, 1.5, ' 안녕하세요. 네,', first),
			_Piece(1.5, 3.0, ' 헤임달이에요.', second),
		]
		return iter(pieces), _Info(language, 3.0)


def _wav(seconds: float = 1.0) -> bytes:
	"""16kHz 모노 무음 wav 예요."""
	buffer = io.BytesIO()
	with wave.open(buffer, 'wb') as out:
		out.setnchannels(1)
		out.setsampwidth(2)
		out.setframerate(16000)
		out.writeframes(b'\0\0' * int(16000 * seconds))
	return buffer.getvalue()


def _models(root: Path) -> dict[str, Path]:
	"""CT2 폴더 2개와 CT2 가 아닌 폴더 1개를 만들어 찾아요."""
	for name in ['b-ct2-int8', 'a-ct2-fp16', 'not-a-model']:
		(root / name).mkdir()
	for name in ['b-ct2-int8', 'a-ct2-fp16']:
		(root / name / 'model.bin').write_bytes(b'')
	return find_models(root)


def test_finds_ct2_folders_and_transcribes(tmp_path: Path) -> None:
	"""CT2 폴더만 찾고, model 을 안 주면 이름 순 첫 모델로 받아써요."""
	fake = _Fake()
	loaded: list[Path] = []

	def load(path: Path) -> _Fake:
		loaded.append(path)
		return fake

	client = TestClient(create_app(_models(tmp_path), load))
	assert client.get('/v1/models').json() == [
		{'name': 'a-ct2-fp16', 'default': True},
		{'name': 'b-ct2-int8', 'default': False},
	]
	client.post('/v1/transcribe', files={'file': ('a.wav', _wav())})
	reply = client.post(
		'/v1/transcribe', files={'file': ('a.wav', _wav())}, data={'hotwords': '헤임달'}
	)
	body = reply.json()
	assert body['model'] == 'a-ct2-fp16'
	assert body['text'] == '안녕하세요. 네, 헤임달이에요.'
	assert body['segments'][1] == {
		'start': 1.5,
		'end': 3.0,
		'text': '헤임달이에요.',
		'speaker': None,
	}
	assert fake.calls[-1] == {'samples': 16000, 'hotwords': '헤임달', 'words': False}
	assert loaded == [tmp_path / 'a-ct2-fp16']  # 두 번 불러도 한 번만 올려요


def test_splits_segments_where_the_speaker_changes(tmp_path: Path) -> None:
	"""화자 분리를 켜면 낱말마다 화자를 붙여, 바뀌는 곳에서 구간을 나눠요."""
	turns = [Turn(0.0, 0.85, 'A'), Turn(0.85, 3.0, 'B')]
	app = create_app(_models(tmp_path), lambda _: _Fake(), diarizer=lambda _: turns)
	files = {'file': ('a.wav', _wav())}
	body = TestClient(app).post('/v1/transcribe', files=files, data={'diarize': 'true'}).json()
	assert [(s['speaker'], s['text']) for s in body['segments']] == [
		('A', '안녕하세요.'),
		('B', '네,'),
		('B', '헤임달이에요.'),
	]
	assert body['segments'][1]['start'] == 0.9


def test_speaker_of_prefers_overlap_then_nearest() -> None:
	"""가장 많이 겹치는 화자, 안 겹치면 가장 가까운 화자예요."""
	turns = [Turn(0.0, 1.0, 'A'), Turn(1.0, 2.0, 'B'), Turn(5.0, 6.0, 'C')]
	assert speaker_of(0.8, 1.6, turns) == 'B'
	assert speaker_of(4.0, 4.4, turns) == 'C'
	assert speaker_of(0.0, 1.0, []) is None


def test_single_ct2_folder_is_one_model(tmp_path: Path) -> None:
	"""CT2 폴더 하나를 주면 그 폴더가 모델 하나예요."""
	(tmp_path / 'one').mkdir()
	(tmp_path / 'one' / 'model.bin').write_bytes(b'')
	assert find_models(tmp_path / 'one') == {'one': tmp_path / 'one'}
	(tmp_path / 'empty').mkdir()
	with pytest.raises(ValueError, match='찾지 못했어요'):
		create_app(find_models(tmp_path / 'empty'), lambda _: _Fake())


def test_rejects_bad_requests_and_wrong_token(
	tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
	"""없는 모델 404, 읽을 수 없는 음성 · 화자 분리 없이 뜬 서버 400, 틀린 토큰 401 이에요."""
	client = TestClient(create_app(_models(tmp_path), lambda _: _Fake()))
	wav = {'file': ('a.wav', _wav())}
	assert client.post('/v1/transcribe', files=wav, data={'model': '../../etc'}).status_code == 404
	bad = client.post('/v1/transcribe', files={'file': ('a.wav', b'bad')})
	assert bad.status_code == 400
	assert '읽을 수 없어요' in bad.json()['detail']
	diarize = client.post('/v1/transcribe', files=wav, data={'diarize': 'true'})
	assert diarize.status_code == 400
	assert '--diarize' in diarize.json()['detail']
	monkeypatch.setenv(TOKEN_ENV, 'secret')
	assert client.get('/v1/models').status_code == 401
	headers = {'Authorization': 'Bearer secret'}
	assert client.get('/v1/models', headers=headers).status_code == 200
