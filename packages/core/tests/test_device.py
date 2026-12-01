"""장치 고르기 테스트: NVIDIA 는 bf16 + 8비트, Apple GPU · CPU 는 fp32 + 기본 AdamW."""

from pathlib import Path

import pytest
import torch

from heimdall.core import device
from heimdall.core.config import TrainConfig
from heimdall.core.train import _training_args


def test_precision_follows_the_device(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
	"""cuda 만 bf16 · 8비트 옵티마이저 · 핀 메모리를 켜고, mps · cpu 는 모두 꺼요."""
	assert device.train_precision('cuda') == device.Precision(True, 'adamw_bnb_8bit', True)
	assert device.train_precision('mps') == device.Precision(False, 'adamw_torch', False)
	assert device.half_dtype('mps') == torch.float16
	assert device.half_dtype('cpu') == torch.float32
	assert device.peak_memory_gb('cpu') == 0.0

	monkeypatch.setattr('heimdall.core.train.accelerator', lambda: 'cpu')
	config = TrainConfig(
		base_model='openai/whisper-tiny',
		train_manifest='t.jsonl',
		dev_manifest='d.jsonl',
		rulebook='r.yaml',
	)
	args = _training_args(config, tmp_path, seed=1, bench=True)
	assert (args.bf16, args.optim, args.dataloader_pin_memory) == (False, 'adamw_torch', False)


def test_accelerator_prefers_cuda_then_mps(monkeypatch: pytest.MonkeyPatch) -> None:
	"""NVIDIA 가 있으면 cuda, 없고 Apple GPU 가 있으면 mps, 둘 다 없으면 cpu 예요."""
	monkeypatch.setattr(torch.cuda, 'is_available', lambda: False)
	monkeypatch.setattr(torch.backends.mps, 'is_available', lambda: True)
	assert device.accelerator() == 'mps'
	monkeypatch.setattr(torch.backends.mps, 'is_available', lambda: False)
	assert device.accelerator() == 'cpu'
	monkeypatch.setattr(torch.cuda, 'is_available', lambda: True)
	assert device.accelerator() == 'cuda'
