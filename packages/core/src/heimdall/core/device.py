"""학습 · 추론에 쓸 장치를 골라요: NVIDIA GPU(cuda) → Apple GPU(mps) → CPU 순서예요.

학습 설정(정밀도 · 옵티마이저)과 추론 자료형을 장치마다 하나로 정해서, 같은 코드가
Windows · WSL(4060), Mac(M1 · M2 …), 클라우드 GPU 에서 돌아요.
"""

from typing import Literal, NamedTuple

import torch

Device = Literal['cuda', 'mps', 'cpu']
"""학습 · 추론 장치."""


def accelerator() -> Device:
	"""쓸 수 있는 가장 빠른 장치예요."""
	if torch.cuda.is_available():
		return 'cuda'
	if torch.backends.mps.is_available():
		return 'mps'
	return 'cpu'


def half_dtype(device: Device) -> torch.dtype:
	"""추론에 쓸 자료형이에요. GPU(cuda · mps)는 fp16, CPU 는 fp32 예요."""
	return torch.float32 if device == 'cpu' else torch.float16


def peak_memory_gb(device: Device) -> float:
	"""지금까지 쓴 GPU 메모리(GB)예요. mps 는 통합 메모리 중 GPU 드라이버가 잡은 양이에요."""
	if device == 'cuda':
		return round(torch.cuda.max_memory_allocated() / 1e9, 1)
	if device == 'mps':
		return round(torch.mps.driver_allocated_memory() / 1e9, 1)
	return 0.0


def device_name(device: Device) -> str | None:
	"""장치 이름이에요 (env.json 기록용). CPU 면 None."""
	if device == 'cuda':
		return torch.cuda.get_device_name()
	return 'Apple GPU (mps)' if device == 'mps' else None


class Precision(NamedTuple):
	"""장치마다 학습 정밀도 · 옵티마이저 (Trainer 인자)."""

	bf16: bool
	optim: str
	pin_memory: bool


def train_precision(device: Device) -> Precision:
	"""장치마다 학습 정밀도 · 옵티마이저예요.

	NVIDIA 는 bf16 + bitsandbytes 8비트 AdamW 로 VRAM 을 아껴요. Apple GPU 는 bf16 을 하드웨어로
	못 하고(M1) 8비트 옵티마이저가 CUDA 전용이라 fp32 + 기본 AdamW 예요.
	핀 메모리도 cuda 에서만 켜요.
	"""
	cuda = device == 'cuda'
	return Precision(bf16=cuda, optim='adamw_bnb_8bit' if cuda else 'adamw_torch', pin_memory=cuda)
