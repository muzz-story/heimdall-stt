"""학습 설정 테스트."""

import pytest

from heimdall.core.config import TrainConfig


def test_config_refuses_test_split() -> None:
	"""test split 을 dev manifest 로 주면 설정 단계에서 막아요."""
	with pytest.raises(ValueError, match='test split'):
		TrainConfig(
			base_model='openai/whisper-small',
			train_manifest='datasets/data-v1/manifest.jsonl',
			dev_manifest='evalsets/eval-v1/test.jsonl',
			rulebook='rulebooks/v1.yaml',
		)
