"""학습한 모델을 서빙용 CTranslate2(CT2) 형식으로 바꿔요.

CT2 int8 모델은 faster-whisper 로 CPU 에서도 빠르게 돌아요.
"""

from pathlib import Path

from ctranslate2.converters import TransformersConverter
from transformers import WhisperFeatureExtractor

from heimdall.core.merge import merge_lora


def convert_ct2(model_dir: Path, out_dir: Path, quantization: str = 'int8') -> Path:
	"""모델을 CT2 로 변환해요. LoRA 어댑터면 먼저 out_dir 옆 merged/ 에 합쳐요.

	Args:
		model_dir: Transformers 모델 폴더 또는 LoRA 어댑터 폴더.
		out_dir: 변환 결과 폴더 (예: models/v1/ct2-int8). 이미 있으면 실패해요.
		quantization: 양자화 방식 (int8 · float16 · int8_float16 등).

	Returns:
		out_dir.

	Raises:
		RuntimeError: out_dir 가 이미 있을 때.
	"""
	if (model_dir / 'adapter_config.json').exists():
		model_dir = merge_lora(model_dir, out_dir.parent / 'merged')
	converter = TransformersConverter(str(model_dir), copy_files=['tokenizer.json'])
	converter.convert(str(out_dir), quantization=quantization)
	# transformers v5 는 특징 추출 설정을 processor_config.json 안에 넣는데,
	# faster-whisper 는 preprocessor_config.json 에서 mel 개수(turbo 는 128)를 읽어요
	WhisperFeatureExtractor.from_pretrained(str(model_dir)).save_pretrained(str(out_dir))
	return out_dir
