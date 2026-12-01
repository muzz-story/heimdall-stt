"""평가셋 · 데이터셋 버전 테스트."""

import json
from pathlib import Path

import numpy as np
import pytest
import soundfile as sf

from heimdall.core.data import SAMPLE_RATE, load_manifest
from heimdall.data.records import AudioFile, ClipRecord, add_audio
from heimdall.data.splits import build_dataset, build_evalset, pick_speakers, preview_evalset


def test_pick_speakers_fills_ratio_by_whole_speakers() -> None:
	"""화자를 쪼개지 않고 비율이 찰 때까지 넣어요."""
	seconds = {f's{i}': 10.0 for i in range(10)}
	test, dev = pick_speakers(seconds, 0.1, 0.1, seed=0)
	assert len(test) == len(dev) == 1
	assert set(test).isdisjoint(dev)
	assert pick_speakers(seconds, 0.1, 0.1, seed=0) == (test, dev)


def test_pick_speakers_needs_a_training_speaker() -> None:
	"""화자가 둘뿐이면 학습에 남는 화자가 없어서 거절해요."""
	with pytest.raises(ValueError, match='나눌 수 없어요'):
		pick_speakers({'a': 1.0, 'b': 1.0}, 0.1, 0.1, seed=0)


def _save(
	audio: str,
	speaker: str,
	source: str = 'own-rec',
	status: str = 'confirmed',
	seconds: float = 20,
) -> None:
	"""녹음 하나와 거기서 자른 10초짜리 클립 2개 기록을 만들어요.

	Args:
		audio: 녹음 id.
		speaker: 화자 id.
		source: 출처 id.
		status: 클립 상태.
		seconds: 녹음 길이(초).
	"""
	records = [
		ClipRecord.model_validate(
			{
				'clip': f'clips/{audio}-{n:04d}.wav',
				'text': '안녕하세요',
				'speaker': speaker,
				'source': source,
				'audio': audio,
				'start': n * 10.0,
				'end': n * 10.0 + 10,
				'status': status,
			}
		)
		for n in range(2)
	]
	add_audio(
		AudioFile(id=audio, source=source, origin='x', sha256=audio, seconds=seconds, consent=True),
		records,
	)


def test_evalset_and_dataset_keep_speakers_apart(data_root: Path) -> None:
	"""평가셋은 own 확정 클립만 화자 단위로 나누고, 데이터셋에서는 그 화자 · 녹음이 빠져요."""
	for i in range(5):
		_save(f'a{i}', f's{i}')
	_save('t0', 'tts-voice', source='tts-check')
	_save('d0', 's9', status='draft')

	preview = preview_evalset(test_ratio=0.2, dev_ratio=0.2)
	info = build_evalset('eval-v1', test_ratio=0.2, dev_ratio=0.2)
	for split in ('dev', 'test'):
		assert preview[split]['clips'] == info[split]['clips']  # type: ignore[index]
	assert preview['train']['clips'] == 8  # 데이터셋과 같은 규칙으로 세요
	folder = data_root / 'evalsets' / 'eval-v1'
	dev = load_manifest(folder / 'dev.jsonl')
	test = load_manifest(folder / 'test.jsonl')
	held = {row.speaker for row in dev + test}
	assert {row.speaker for row in dev}.isdisjoint({row.speaker for row in test})
	assert 'tts-voice' not in held
	assert 's9' not in held
	assert json.loads((folder / 'info.json').read_text('utf-8'))['test'] == info['test']

	build_dataset('data-v1', 'eval-v1')
	train = load_manifest(data_root / 'datasets' / 'data-v1' / 'manifest.jsonl')
	assert {row.speaker for row in train}.isdisjoint(held)
	# TTS 는 학습에는 들어가고, 초안(draft)은 사람이 확정하기 전이라 빠져요
	assert 'tts-voice' in {row.speaker for row in train}
	assert 's9' not in {row.speaker for row in train}
	assert len(train) == 8


def test_versions_are_locked(data_root: Path) -> None:
	"""만든 버전은 읽기 전용이고, 같은 이름으로 다시 만들 수 없어요."""
	for i in range(5):
		_save(f'a{i}', f's{i}')
	build_evalset('eval-v1', test_ratio=0.2, dev_ratio=0.2)
	dev = data_root / 'evalsets' / 'eval-v1' / 'dev.jsonl'
	with pytest.raises(PermissionError):
		dev.write_text('', encoding='utf-8')
	with pytest.raises(FileExistsError):
		build_evalset('eval-v1')


def _long_recording(data_root: Path, audio: str, seconds: int) -> None:
	"""원본 목록 · 원본 파일 · 확정 클립 2개를 갖춘 직접 녹음을 만들어요.

	Args:
		data_root: 데이터 폴더.
		audio: 녹음 id.
		seconds: 녹음 길이(초).
	"""
	raw = data_root / 'raw' / 'own-rec' / f'{audio}.wav'
	raw.parent.mkdir(parents=True, exist_ok=True)
	sf.write(raw, np.zeros(seconds * SAMPLE_RATE, dtype=np.float32), SAMPLE_RATE)
	_save(audio, 'long-speaker', seconds=seconds)


def test_checksets_and_reviewed(data_root: Path) -> None:
	"""2차 검수도 확정으로 치고, 일반 · 긴 파일 체크셋을 만든 뒤 데이터셋에서 그 녹음을 빼요."""
	for i in range(5):
		_save(f'a{i}', f's{i}', status='reviewed')
	_save('p0', 'pub-voice', source='pub-set')
	_long_recording(data_root, 'L0', seconds=40)
	_long_recording(data_root, 'L1', seconds=5)

	info = build_evalset('eval-v1', 0.2, 0.2, general=('pub-set',), longform_minutes=0.5)
	folder = data_root / 'evalsets' / 'eval-v1'
	(row,) = load_manifest(folder / 'longform.jsonl')
	assert row.text == '안녕하세요 안녕하세요'
	audio, rate = sf.read(data_root / row.clip)
	assert (rate, len(audio)) == (SAMPLE_RATE, 40 * SAMPLE_RATE)
	assert {r.speaker for r in load_manifest(folder / 'general.jsonl')} == {'pub-voice'}
	held = load_manifest(folder / 'dev.jsonl') + load_manifest(folder / 'test.jsonl')
	# 같은 화자의 짧은 녹음(L1)은 dev · test 에 들어가도, 긴 파일로 쓴 녹음(L0)은 빠져요
	assert 'long-speaker' in {r.speaker for r in held}
	assert not any(r.clip.startswith('clips/L0') for r in held)
	assert info['longform'] == {
		'clips': 1,
		'reviewed': 0,
		'hours': 0.011,
		'speakers': ['long-speaker'],
		'audio': ['L0'],
	}

	build_dataset('data-v1', 'eval-v1')
	train = load_manifest(data_root / 'datasets' / 'data-v1' / 'manifest.jsonl')
	assert {r.source for r in train}.isdisjoint({'pub-set'})
	assert not any(r.clip.startswith('clips/L0') for r in train)


def test_general_refuses_own_source(data_root: Path) -> None:
	"""직접 녹음은 dev · test 에 쓰니까 일반 체크셋 출처로는 받지 않고, 폴더도 남기지 않아요."""
	with pytest.raises(ValueError, match='일반 체크셋'):
		build_evalset('eval-v1', general=('own-rec',))
	assert not (data_root / 'evalsets' / 'eval-v1').exists()
