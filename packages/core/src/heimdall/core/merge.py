"""LoRA 어댑터를 베이스 모델에 합쳐 보통 모델 하나로 만들어요.

합친 모델은 어댑터 없이 바로 채점 · 변환할 수 있어요.
"""

from pathlib import Path

from peft import PeftConfig, PeftModel
from transformers import WhisperForConditionalGeneration, WhisperProcessor


def merged_model(adapter_dir: Path) -> WhisperForConditionalGeneration:
	"""어댑터를 베이스 모델에 메모리에서 합쳐요. 베이스 모델 이름은 adapter_config.json 에서 읽어요.

	Args:
		adapter_dir: 학습 결과 어댑터 폴더 (runs/seed-N/final).

	Returns:
		어댑터가 없는 보통 Whisper 모델.

	Raises:
		ValueError: 어댑터 설정에 베이스 모델 이름이 없을 때.
	"""
	base_name = PeftConfig.from_pretrained(str(adapter_dir)).base_model_name_or_path
	if base_name is None:
		raise ValueError(f'{adapter_dir} 에 베이스 모델 이름이 없어요')
	base = WhisperForConditionalGeneration.from_pretrained(base_name)
	merged = PeftModel.from_pretrained(base, str(adapter_dir)).merge_and_unload()
	assert isinstance(merged, WhisperForConditionalGeneration)
	return merged


def merge_lora(adapter_dir: Path, out_dir: Path) -> Path:
	"""어댑터를 베이스 모델에 합쳐 프로세서와 함께 저장해요.

	Args:
		adapter_dir: 학습 결과 어댑터 폴더 (runs/seed-N/final).
		out_dir: 합친 모델을 저장할 폴더.

	Returns:
		out_dir.
	"""
	merged_model(adapter_dir).save_pretrained(str(out_dir))
	WhisperProcessor.from_pretrained(str(adapter_dir)).save_pretrained(str(out_dir))
	return out_dir
