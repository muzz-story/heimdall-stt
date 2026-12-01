"""학습 설정(config.yaml)의 모양과 데이터 폴더 경로를 정해요.

설정 파일의 경로 값(manifest · 규칙서)은 모두 데이터 폴더 기준 상대 경로예요.
"""

import os
from pathlib import Path
from typing import Final, Literal

import yaml
from pydantic import BaseModel, field_validator

# 클라우드 패키지에서는 풀어 둔 폴더를 가리키게 환경변수로 바꿔요
DATA_ROOT: Final = Path(os.environ.get('HEIMDALL_DATA_ROOT', Path.home() / 'stt-studio-data'))
"""데이터 폴더. 클립 · manifest · 규칙서 · 실험 결과가 모두 이 아래에 있어요."""


def data_path(relative: str | Path) -> Path:
	"""데이터 폴더 기준 상대 경로를 실제 경로로 바꿔요.

	Args:
		relative: 데이터 폴더 기준 경로. 절대 경로를 주면 그대로 써요.

	Returns:
		실제 파일 경로.
	"""
	return DATA_ROOT / relative


class LoraConfig(BaseModel):
	"""LoRA 어댑터 설정.

	Attributes:
		r: 어댑터 행렬의 랭크. 클수록 표현력과 메모리가 같이 늘어요.
		alpha: 어댑터 출력 배율. 보통 r 의 2배를 써요.
		dropout: 어댑터에 거는 드롭아웃 비율.
		targets: 어댑터를 붙일 층 이름 (Whisper 어텐션의 q · k · v · out).
	"""

	r: int = 16
	alpha: int = 32
	dropout: float = 0.05
	targets: list[str] = ['q_proj', 'k_proj', 'v_proj', 'out_proj']


class NoiseConfig(BaseModel):
	"""잡음 섞기 설정.

	Attributes:
		dir: 잡음 wav(16kHz)를 넣어 둔 폴더 (데이터 폴더 기준). 하위 폴더까지 찾아요.
		snr_db: 신호 대 잡음비 범위(dB) (최소, 최대). 작을수록 잡음이 커요.
		prob: 클립 하나에 잡음을 섞을 확률.
	"""

	dir: str = 'noise'
	snr_db: tuple[float, float] = (5, 20)
	prob: float = 0.5


class AugmentConfig(BaseModel):
	"""학습 데이터 증강 설정.

	Attributes:
		spec_augment: 모델 안에서 스펙트로그램 일부를 가리는 SpecAugment 를 켤지.
		speed: 속도 바꾸기 범위 (최소, 최대). None 이면 꺼요.
		noise: 잡음 섞기 설정. None 이면 꺼요.
		phone: 클립 하나를 전화 음질(300~3400Hz · 8비트)로 바꿀 확률. 0 이면 꺼요.
	"""

	spec_augment: bool = True
	speed: tuple[float, float] | None = (0.9, 1.1)
	noise: NoiseConfig | None = NoiseConfig()
	phone: float = 0.0


class TrainConfig(BaseModel):
	"""학습 한 번의 레시피 (config.yaml 한 파일).

	Attributes:
		base_model: 시작할 Hugging Face 모델 이름 (예: openai/whisper-small).
		method: 학습 방식. full = 전체 학습(최대), decoder = 디코더만(가볍게),
			lora = 인코더+디코더 LoRA(균형).
		train_manifest: 학습용 manifest 경로.
		dev_manifest: 에폭마다 CER 을 재고 최고 모델을 고를 dev manifest 경로.
		rulebook: 채점 정규화에 쓸 전사 규칙서 경로.
		language: 인식 언어 코드.
		epochs: 학습 에폭 수. 소수도 돼요.
		learning_rate: 학습률.
		warmup: 학습률 워밍업. 1 미만이면 전체 스텝 비율, 1 이상이면 스텝 수예요.
		batch_size: GPU 에 한 번에 올리는 클립 수.
		grad_accum: 기울기를 모아서 한 번에 반영할 횟수. 실질 배치 = batch_size × grad_accum.
		lora: LoRA 설정. method 가 lora 일 때만 써요.
		augment: 증강 설정.
	"""

	base_model: str
	method: Literal['full', 'decoder', 'lora'] = 'lora'
	train_manifest: str
	dev_manifest: str
	rulebook: str
	language: str = 'ko'
	epochs: float = 3
	learning_rate: float = 1e-5
	warmup: float = 0.1
	batch_size: int = 1
	grad_accum: int = 16
	lora: LoraConfig = LoraConfig()
	augment: AugmentConfig = AugmentConfig()

	@field_validator('train_manifest', 'dev_manifest')
	@classmethod
	def _no_test_split(cls, value: str) -> str:
		"""학습 · dev manifest 로 test split 을 주면 거절해요.

		Args:
			value: 검사할 manifest 경로.

		Returns:
			문제없으면 받은 경로 그대로.

		Raises:
			ValueError: 파일 이름이 test 일 때.
		"""
		# test split 은 최종 발표용으로 잠가 두므로 학습 · 고르기에 쓰면 안 돼요
		if Path(value).stem == 'test':
			raise ValueError(f'test split 은 학습에 쓸 수 없어요: {value}')
		return value


def load_config(path: Path) -> TrainConfig:
	"""config.yaml 을 읽어 검사한 설정으로 돌려줘요.

	Args:
		path: config.yaml 경로.

	Returns:
		검사를 통과한 학습 설정.

	Raises:
		pydantic.ValidationError: 필수 값이 없거나 값이 잘못됐을 때.
	"""
	return TrainConfig.model_validate(yaml.safe_load(path.read_text(encoding='utf-8')))
