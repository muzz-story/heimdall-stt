"""manifest · 음성 읽기 · 증강 테스트."""

from pathlib import Path

import numpy as np
import pytest
import soundfile as sf

from heimdall.core.config import AugmentConfig, NoiseConfig
from heimdall.core.data import (
	ClipDataset,
	load_audio,
	load_manifest,
	load_noise,
	mix_noise,
	phone_quality,
	speed_perturb,
)


def test_load_manifest_skips_blank_lines(tmp_path: Path) -> None:
	"""빈 줄은 건너뛰고, 없는 필드는 기본값으로 채워요."""
	manifest = tmp_path / 'manifest.jsonl'
	manifest.write_text(
		'{"clip":"clips/c1.wav","text":"안녕","speaker":"s01"}\n\n{"clip":"clips/c2.wav","text":""}\n',
		encoding='utf-8',
	)
	rows = load_manifest(manifest)
	assert [row.clip for row in rows] == ['clips/c1.wav', 'clips/c2.wav']
	assert rows[0].speaker == 's01'


def test_load_audio_rejects_other_sample_rates(tmp_path: Path) -> None:
	"""16kHz 가 아닌 음성은 전처리를 하라고 거절해요."""
	path = tmp_path / 'phone.wav'
	sf.write(path, np.zeros(8000, dtype=np.float32), 8000)
	with pytest.raises(ValueError, match='16kHz'):
		load_audio(path)


def test_load_audio_mixes_stereo_to_mono(tmp_path: Path) -> None:
	"""스테레오는 모노 하나로 합쳐요."""
	path = tmp_path / 'stereo.wav'
	sf.write(path, np.ones((16000, 2), dtype=np.float32) * 0.5, 16000)
	assert load_audio(path).shape == (16000,)


def test_speed_perturb_changes_length() -> None:
	"""빠르게 하면 짧아지고 느리게 하면 길어져요."""
	audio = np.sin(np.arange(16000, dtype=np.float32))
	assert len(speed_perturb(audio, 1.1)) == pytest.approx(16000 / 1.1, abs=2)
	assert len(speed_perturb(audio, 0.9)) == pytest.approx(16000 / 0.9, abs=2)


def test_mix_noise_hits_target_snr() -> None:
	"""섞은 결과의 신호 대 잡음비가 요청한 dB 와 같아요."""
	rng = np.random.default_rng(0)
	audio = np.sin(np.arange(16000) / 5).astype(np.float32)
	noise = rng.normal(0, 1, 16000).astype(np.float32)
	added = mix_noise(audio, noise, 10) - audio
	assert 10 * np.log10(np.mean(audio**2) / np.mean(added**2)) == pytest.approx(10, abs=0.01)


def test_mix_noise_keeps_silence() -> None:
	"""말 없는 클립에는 잡음을 더하지 않아요 (세기를 맞출 음성이 없어서)."""
	silence = np.zeros(1600, dtype=np.float32)
	assert not mix_noise(silence, np.ones(1600, dtype=np.float32), 10).any()


def test_load_noise_tiles_short_and_cuts_long(tmp_path: Path) -> None:
	"""짧은 잡음은 이어 붙이고, 긴 잡음은 필요한 길이만 잘라 읽어요."""
	short, long = tmp_path / 'short.wav', tmp_path / 'long.wav'
	sf.write(short, np.full(100, 0.5, dtype=np.float32), 16000)
	sf.write(long, np.full(48000, 0.5, dtype=np.float32), 16000)
	assert load_noise(short, 250).shape == (250,)
	assert load_noise(long, 16000).shape == (16000,)


def test_phone_quality_keeps_only_phone_band() -> None:
	"""1kHz 소리는 남기고 6kHz 소리는 지워요."""
	t = np.arange(16000) / 16000
	keep = np.sin(2 * np.pi * 1000 * t).astype(np.float32) * 0.5
	drop = np.sin(2 * np.pi * 6000 * t).astype(np.float32) * 0.5
	assert np.mean(phone_quality(keep) ** 2) > 0.9 * np.mean(keep**2)
	assert np.mean(phone_quality(drop) ** 2) < 0.01 * np.mean(drop**2)


def test_dataset_refuses_missing_noise(tmp_path: Path) -> None:
	"""잡음 섞기가 켜져 있는데 잡음 파일이 없으면 학습 전에 멈춰요."""
	augment = AugmentConfig(noise=NoiseConfig(dir=str(tmp_path)))
	with pytest.raises(FileNotFoundError, match='잡음 wav 가 없어요'):
		ClipDataset([], None, augment)  # pyright: ignore[reportArgumentType]  # 잡음 확인은 프로세서를 안 써요
