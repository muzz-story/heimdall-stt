"""manifest 와 음성을 읽어 학습용 텐서로 만들어요.

manifest 는 한 줄에 클립 하나인 JSON Lines 파일이에요. 로컬과 클라우드가 같은 형식을 써요.
"""

import json
import math
import random
from dataclasses import dataclass
from pathlib import Path
from typing import Final

import numpy as np
import soundfile as sf
import torch
from pydantic import BaseModel
from torch.utils.data import Dataset
from transformers import WhisperProcessor

from heimdall.core.config import AugmentConfig, data_path

SAMPLE_RATE: Final = 16000
"""Whisper 가 받는 샘플링 속도(Hz). 전처리에서 모든 클립을 이 속도로 맞춰요."""

PHONE_BAND: Final = (300, 3400)
"""유선 전화가 전하는 주파수 범위(Hz). 이 밖의 소리는 전화 음질 증강에서 지워요."""


class ClipRow(BaseModel):
	"""manifest 한 줄 = 클립 하나.

	Attributes:
		clip: 데이터 폴더 기준 wav 경로 (16kHz).
		text: 정답 전사. 말이 없는 클립은 빈 문자열이에요.
		speaker: 화자 id. 평가셋을 화자 단위로 나눌 때 써요.
		env: 녹음 환경 (예: meeting, phone). 채점 때 환경별 CER 로 나눠 보여줘요.
		source: 출처 장부의 출처 id.
	"""

	clip: str
	text: str
	speaker: str = ''
	env: str = ''
	source: str = ''


def load_manifest(path: Path) -> list[ClipRow]:
	"""manifest(JSON Lines)를 읽어요. 빈 줄은 건너뛰어요.

	Args:
		path: manifest 파일 경로.

	Returns:
		클립 목록 (파일 순서 그대로).

	Raises:
		pydantic.ValidationError: clip 이나 text 가 없는 줄이 있을 때.
	"""
	lines = path.read_text(encoding='utf-8').splitlines()
	return [ClipRow.model_validate(json.loads(line)) for line in lines if line.strip()]


def load_audio(path: Path) -> np.ndarray:
	"""wav 를 읽어 모노 float32 배열로 돌려줘요. 스테레오는 평균으로 합쳐요.

	Args:
		path: wav 파일 경로.

	Returns:
		[-1, 1] 범위의 모노 음성.

	Raises:
		ValueError: 샘플링 속도가 16kHz 가 아닐 때.
	"""
	audio, rate = sf.read(path, dtype='float32', always_2d=True)
	if rate != SAMPLE_RATE:
		raise ValueError(f'{path} 는 {rate}Hz 예요. 전처리로 16kHz 로 바꿔 주세요')
	return audio.mean(axis=1)


def speed_perturb(audio: np.ndarray, factor: float) -> np.ndarray:
	"""음성 속도를 바꿔요. sox speed 처럼 길이와 음높이가 같이 바뀌어요.

	Args:
		audio: 모노 음성.
		factor: 속도 배율. 1 보다 크면 빨라지고 짧아져요.

	Returns:
		길이가 약 len(audio) / factor 인 새 음성.
	"""
	positions = np.arange(0, len(audio) - 1, factor)
	return np.interp(positions, np.arange(len(audio)), audio).astype(np.float32)


def load_noise(path: Path, length: int) -> np.ndarray:
	"""잡음 파일에서 length 샘플만큼 무작위 구간을 읽어요. 파일이 짧으면 이어 붙여요.

	긴 잡음 파일도 필요한 만큼만 읽어서 메모리를 아껴요.

	Args:
		path: 16kHz 잡음 wav 경로.
		length: 필요한 샘플 수 (섞을 음성 길이).

	Returns:
		길이가 length 인 모노 잡음.

	Raises:
		ValueError: 16kHz 가 아니거나 빈 파일일 때.
	"""
	info = sf.info(path)
	if info.samplerate != SAMPLE_RATE or info.frames == 0:
		raise ValueError(f'{path} 는 16kHz 잡음 파일이 아니에요 ({info.samplerate}Hz)')
	if info.frames <= length:
		noise = load_audio(path)
		return np.tile(noise, math.ceil(length / len(noise)))[:length]
	start = random.randint(0, info.frames - length)
	noise, _ = sf.read(path, start=start, frames=length, dtype='float32', always_2d=True)
	return noise.mean(axis=1)


def mix_noise(audio: np.ndarray, noise: np.ndarray, snr_db: float) -> np.ndarray:
	"""음성에 잡음을 정한 신호 대 잡음비(SNR)로 섞어요.

	Args:
		audio: 모노 음성.
		noise: audio 와 길이가 같은 모노 잡음.
		snr_db: 신호 대 잡음비(dB). 0 이면 음성과 잡음 세기가 같아요.

	Returns:
		잡음을 섞은 새 음성. 무음 클립은 그대로예요.
	"""
	speech_power = np.mean(audio**2)
	# 잡음이 완전히 0 이면 나눌 수 없어서 아주 작은 값으로 막아요
	noise_power = max(float(np.mean(noise**2)), 1e-10)
	scale = np.sqrt(speech_power / (noise_power * 10 ** (snr_db / 10)))
	return (audio + scale * noise).astype(np.float32)


def phone_quality(audio: np.ndarray) -> np.ndarray:
	"""유선 전화(8kHz)처럼 300~3400Hz 만 남기고 8비트 μ-law 로 거칠게 만들어요.

	샘플링 속도(16kHz)와 길이는 그대로라 다른 클립과 같이 학습할 수 있어요.

	Args:
		audio: 모노 음성.

	Returns:
		전화 음질로 바꾼 새 음성.
	"""
	low, high = PHONE_BAND
	spectrum = np.fft.rfft(audio)
	freqs = np.fft.rfftfreq(len(audio), 1 / SAMPLE_RATE)
	spectrum[(freqs < low) | (freqs > high)] = 0
	band = np.clip(np.fft.irfft(spectrum, len(audio)), -1, 1)
	# 전화망(G.711)이 8비트로 줄일 때 생기는 양자화 잡음까지 흉내 내요
	mu = 255
	coded = np.round(np.sign(band) * np.log1p(mu * np.abs(band)) / np.log1p(mu) * 127) / 127
	return (np.sign(coded) * np.expm1(np.abs(coded) * np.log1p(mu)) / mu).astype(np.float32)


class ClipDataset(Dataset):
	"""클립 목록을 Whisper 입력(mel 특징 + 정답 토큰)으로 바꿔 주는 데이터셋.

	Attributes:
		rows: 클립 목록.
		processor: 특징 추출기와 토크나이저를 가진 Whisper 프로세서.
		augment: 증강 설정. 학습용에만 주고, dev 는 None 으로 둬요.
		noise_files: 잡음을 섞을 때 고를 wav 목록.
	"""

	def __init__(
		self,
		rows: list[ClipRow],
		processor: WhisperProcessor,
		augment: AugmentConfig | None = None,
	) -> None:
		"""데이터셋을 만들어요. 잡음 섞기가 켜져 있으면 잡음 파일 목록을 먼저 찾아요.

		Args:
			rows: 클립 목록.
			processor: 언어 · 작업이 정해진 Whisper 프로세서.
			augment: 증강 설정. None 이면 그대로 써요.

		Raises:
			FileNotFoundError: 잡음 섞기가 켜져 있는데 잡음 폴더에 wav 가 없을 때.
		"""
		self.rows = rows
		self.processor = processor
		self.augment = augment
		self.noise_files: list[Path] = []
		if augment and augment.noise:
			folder = data_path(augment.noise.dir)
			self.noise_files = sorted(folder.rglob('*.wav'))
			# 조용히 잡음 없이 학습하면 실험 기록과 실제 학습이 달라져서 바로 멈춰요
			if not self.noise_files:
				raise FileNotFoundError(
					f'잡음 wav 가 없어요: {folder}. 16kHz 잡음을 넣거나 config 에 '
					'augment.noise: null 을 적어 주세요'
				)

	def __len__(self) -> int:
		"""클립 수를 돌려줘요."""
		return len(self.rows)

	def __getitem__(self, index: int) -> dict[str, object]:
		"""클립 하나를 읽어 모델 입력으로 바꿔요.

		Args:
			index: 클립 순번.

		Returns:
			input_features(mel 특징)와 labels(정답 토큰 id)를 담은 사전.
		"""
		row = self.rows[index]
		audio = load_audio(data_path(row.clip))
		if self.augment:
			audio = self._augment(audio, self.augment)
		features = self.processor.feature_extractor(audio, sampling_rate=SAMPLE_RATE)
		labels = self.processor.tokenizer(row.text).input_ids
		return {'input_features': features.input_features[0], 'labels': labels}

	def _augment(self, audio: np.ndarray, augment: AugmentConfig) -> np.ndarray:
		"""속도 바꾸기 → 잡음 섞기 → 전화 음질 순서로 증강해요.

		실제 통화처럼 방 안 잡음이 먼저 섞인 뒤 전화망을 지나는 순서예요.

		Args:
			audio: 모노 음성.
			augment: 증강 설정.

		Returns:
			증강한 음성.
		"""
		if augment.speed:
			audio = speed_perturb(audio, random.uniform(*augment.speed))
		noise = augment.noise
		if noise and random.random() < noise.prob:
			segment = load_noise(random.choice(self.noise_files), len(audio))
			audio = mix_noise(audio, segment, random.uniform(*noise.snr_db))
		if random.random() < augment.phone:
			audio = phone_quality(audio)
		return audio


@dataclass
class SpeechCollator:
	"""클립 여러 개를 한 배치로 묶어요. 정답 길이를 맞추고 빈 칸은 손실에서 빼요.

	Attributes:
		processor: 패딩에 쓸 Whisper 프로세서.
		decoder_start_token_id: 모델이 디코딩을 시작할 때 스스로 붙이는 토큰 id.
	"""

	processor: WhisperProcessor
	decoder_start_token_id: int

	def __call__(self, items: list[dict[str, object]]) -> dict[str, torch.Tensor]:
		"""배치를 만들어요.

		Args:
			items: ClipDataset 이 돌려준 사전 목록.

		Returns:
			input_features 와 labels 텐서. labels 의 패딩 자리는 -100 이라 손실에서 빠져요.
		"""
		features = [{'input_features': item['input_features']} for item in items]
		batch = self.processor.feature_extractor.pad(features, return_tensors='pt')
		label_batch = self.processor.tokenizer.pad(
			[{'input_ids': item['labels']} for item in items], return_tensors='pt'
		)
		labels = label_batch['input_ids'].masked_fill(label_batch['attention_mask'].ne(1), -100)
		# 모델이 시작 토큰을 스스로 붙이므로 정답에 있으면 한 번 떼어요
		if (labels[:, 0] == self.decoder_start_token_id).all():
			labels = labels[:, 1:]
		batch['labels'] = labels
		return batch
