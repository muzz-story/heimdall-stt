"""녹음 가져오기 · 자르기 테스트."""

from pathlib import Path

import numpy as np
import pytest
import soundfile as sf

from heimdall.core.data import SAMPLE_RATE
from heimdall.data.ingest import Labels, find_silences, group_spans, import_folder
from heimdall.data.records import load_clips, load_index

OWN = Labels('own-rec', env='meeting', consent=True)
"""동의를 받은 직접 녹음 정보."""


def test_group_spans_fills_up_to_limit() -> None:
	"""이어지는 구간을 limit 안에서 묶고, 넘치면 새 클립을 시작해요."""
	spans = [(0, 10), (12, 20), (25, 40), (41, 45)]
	assert group_spans(spans, 30) == [(0, 20), (25, 45)]
	assert group_spans([], 30) == []


def test_find_silences_takes_long_gaps_only() -> None:
	"""3초가 넘는 쉼에서만, 말소리 옆 0.5초를 떼고 최대 10초까지 골라요."""
	second = SAMPLE_RATE
	clips = [(0, 2 * second), (3 * second, 4 * second)]
	# 2~3초 쉼은 짧아서 빼고, 4~20초 쉼에서 4.5초부터 10초만 가져와요
	assert find_silences(clips, 20 * second) == [(int(4.5 * second), int(14.5 * second))]
	# 클립 10개에 하나꼴이라, 클립이 20개면 긴 쉼 둘을 골라요
	many = [(i * 10 * second, i * 10 * second + second) for i in range(20)]
	assert len(find_silences(many, 200 * second)) == 2


def _recording(folder: Path, name: str, seconds: int, seed: int) -> Path:
	"""잡음으로 된 가짜 녹음 파일을 44.1kHz 스테레오로 만들어요.

	Args:
		folder: 저장할 폴더.
		name: 파일 이름.
		seconds: 길이(초).
		seed: 잡음 시드. 다르면 내용(해시)도 달라요.

	Returns:
		만든 파일 경로.
	"""
	folder.mkdir(parents=True, exist_ok=True)
	audio = np.random.default_rng(seed).normal(0, 0.1, (seconds * 44100, 2)).astype(np.float32)
	path = folder / name
	sf.write(path, audio, 44100)
	return path


@pytest.fixture
def fixed_clips(monkeypatch: pytest.MonkeyPatch) -> None:
	"""잡음은 VAD 가 말소리로 안 봐서, 자를 위치를 "처음 1초 + 2초부터 3초"로 고정해요.

	Args:
		monkeypatch: 함수를 바꿀 pytest 도구.
	"""
	second = SAMPLE_RATE
	monkeypatch.setattr(
		'heimdall.data.ingest.find_clips', lambda audio: [(0, second), (2 * second, 3 * second)]
	)


@pytest.mark.usefixtures('fixed_clips')
def test_import_cuts_clips_and_skips_duplicates(data_root: Path, tmp_path: Path) -> None:
	"""녹음을 원본 폴더에 두고 16kHz 클립 · 기록 · 목록을 만들어요. 같은 파일은 한 번만 가져와요."""
	inbox = tmp_path / 'inbox'
	_recording(inbox, 'a.wav', 10, seed=1)
	_recording(inbox / 'sub', 'b.flac', 3, seed=2)
	# 10초 녹음은 3초 뒤 7초 쉼에서 말 없음 클립이 하나 더 생겨요
	assert import_folder(inbox, OWN) == {'imported': 2, 'skipped': 0, 'clips': 5}

	audio = load_index()[0]
	# 44.1kHz 스테레오 10초가 16kHz 모노 10초로 풀려야 해요
	assert audio.seconds == pytest.approx(10, abs=0.01)
	assert audio.consent
	assert (data_root / 'raw' / 'own-rec').is_dir()
	records = load_clips(audio.id)
	assert [r.status for r in records] == ['new', 'new', 'draft']
	assert records[2].flags == ['silence']
	assert (records[2].start, records[2].end, records[2].text) == (3.5, 9.5, '')
	# 화자를 안 주면 녹음 id 를 화자로 써서 평가셋이 녹음 단위로 나뉘어요
	assert {r.speaker for r in records} == {audio.id}
	clip, rate = sf.read(data_root / records[0].clip)
	assert rate == SAMPLE_RATE
	assert clip.shape == (SAMPLE_RATE,)

	_recording(inbox, 'a-copy.wav', 10, seed=1)
	assert import_folder(inbox, OWN) == {'imported': 0, 'skipped': 3, 'clips': 0}


def test_import_refuses_unknown_source_and_missing_consent(data_root: Path, tmp_path: Path) -> None:
	"""출처 장부에 없는 출처와, 동의 표시가 없는 직접 녹음은 가져오지 않아요."""
	with pytest.raises(ValueError, match='출처 장부'):
		import_folder(tmp_path, Labels('unknown'))
	with pytest.raises(ValueError, match='--consent'):
		import_folder(tmp_path, Labels('own-rec'))
