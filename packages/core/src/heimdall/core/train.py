"""Whisper 를 학습해요: 모델 준비 → Trainer 설정 → 학습 · 저장, 그리고 20스텝 예상 시간 재기.

같은 코드가 로컬 GPU 워커와 클라우드 run.sh 에서 돌아요.
진행 상황은 표준 출력에 JSON 한 줄씩 내보내요.
"""

import json
import math
import platform
import sys
import tempfile
import time
from collections.abc import Callable
from pathlib import Path
from typing import Final

import numpy as np
import peft
import torch
import transformers
from transformers import (
	EvalPrediction,
	PreTrainedModel,
	Seq2SeqTrainer,
	Seq2SeqTrainingArguments,
	TrainerCallback,
	TrainerControl,
	TrainerState,
	TrainingArguments,
	WhisperForConditionalGeneration,
	WhisperProcessor,
)
from transformers.trainer_callback import PrinterCallback

from heimdall.core.config import TrainConfig, data_path
from heimdall.core.data import ClipDataset, ClipRow, SpeechCollator, load_manifest
from heimdall.core.device import accelerator, device_name, peak_memory_gb, train_precision
from heimdall.core.evaluate import score
from heimdall.core.normalize import load_rulebook

BENCH_STEPS: Final = 20
"""bench 가 예상 시간을 재려고 돌리는 학습 스텝 수."""


def say(text: str) -> None:
	"""지금 하는 일을 사람이 읽는 한 줄로 내보내요. 스튜디오 화면이 로그의 마지막 줄로 보여줘요.

	Args:
		text: 한 줄 (예: "모델 불러오는 중: openai/whisper-tiny").
	"""
	print(text, flush=True)


def _vram_gb() -> float:
	"""지금까지 쓴 GPU 메모리(GB)를 돌려줘요. GPU 가 없으면 0 이에요."""
	return peak_memory_gb(accelerator())


class JsonProgress(TrainerCallback):
	"""진행 상황을 표준 출력에 JSON 한 줄씩 내보내요. 워커와 클라우드 로그가 이걸 읽어요.

	한 줄 예: {"step": 50, "of": 72, "eta_s": 540, "vram_gb": 5.4, "loss": 0.41}

	Attributes:
		log_path: 같은 줄을 덧붙일 파일 (metrics.jsonl). None 이면 표준 출력에만 써요.
		start: 학습을 시작한 시각 (time.monotonic 기준 초).
	"""

	def __init__(self, log_path: Path | None) -> None:
		"""콜백을 만들어요.

		Args:
			log_path: 진행 줄을 덧붙일 파일. None 이면 파일에 남기지 않아요.
		"""
		self.log_path = log_path
		self.start = time.monotonic()

	def on_train_begin(
		self,
		args: TrainingArguments,
		state: TrainerState,
		control: TrainerControl,
		**kwargs: object,
	) -> None:
		"""학습 시작 시각을 다시 재요. 모델을 올리는 시간은 예상 시간에서 빼려고요.

		Args:
			args: Trainer 학습 인자.
			state: Trainer 진행 상태.
			control: Trainer 흐름 제어.
			**kwargs: Trainer 가 넘기는 나머지 값 (쓰지 않아요).
		"""
		self.start = time.monotonic()
		say(f'학습 시작: {state.max_steps} 스텝 (첫 진행 줄은 {args.logging_steps} 스텝 뒤)')

	def on_epoch_end(
		self,
		args: TrainingArguments,
		state: TrainerState,
		control: TrainerControl,
		**kwargs: object,
	) -> None:
		"""에폭이 끝나 dev 채점을 시작하면 알려요. 채점 동안은 진행 줄이 멈춰서요.

		Args:
			args: Trainer 학습 인자.
			state: Trainer 진행 상태.
			control: Trainer 흐름 제어 (기본 흐름 콜백이 먼저 채점할지 정해요).
			**kwargs: Trainer 가 넘기는 나머지 값 (쓰지 않아요).
		"""
		if control.should_evaluate:
			say(f'에폭 {round(state.epoch or 0)} 끝: dev 평가셋 채점 중')

	def on_save(
		self,
		args: TrainingArguments,
		state: TrainerState,
		control: TrainerControl,
		**kwargs: object,
	) -> None:
		"""체크포인트를 저장했다고 알려요.

		Args:
			args: Trainer 학습 인자.
			state: Trainer 진행 상태.
			control: Trainer 흐름 제어.
			**kwargs: Trainer 가 넘기는 나머지 값 (쓰지 않아요).
		"""
		say(f'체크포인트 저장: step {state.global_step}')

	def seconds_per_step(self, step: int) -> float:
		"""지금까지 한 스텝에 걸린 평균 시간(초)을 돌려줘요.

		Args:
			step: 지금까지 마친 스텝 수.

		Returns:
			스텝당 평균 초.
		"""
		return (time.monotonic() - self.start) / max(step, 1)

	def on_log(
		self,
		args: TrainingArguments,
		state: TrainerState,
		control: TrainerControl,
		logs: dict[str, float] | None = None,
		**kwargs: object,
	) -> None:
		"""Trainer 가 로그를 낼 때마다 진행 줄 하나를 내보내요.

		Args:
			args: Trainer 학습 인자.
			state: Trainer 진행 상태 (지금 스텝 · 전체 스텝).
			control: Trainer 흐름 제어.
			logs: 이번에 낸 값 (loss · learning_rate · eval_cer 등). 진행 줄에 같이 붙여요.
			**kwargs: Trainer 가 넘기는 나머지 값 (쓰지 않아요).
		"""
		step, total = state.global_step, state.max_steps
		eta = self.seconds_per_step(step) * (total - step)
		line = json.dumps(
			{'step': step, 'of': total, 'eta_s': round(eta), 'vram_gb': _vram_gb()} | (logs or {})
		)
		print(line, flush=True)
		if self.log_path:
			with self.log_path.open('a', encoding='utf-8') as log:
				log.write(line + '\n')


def build_model(config: TrainConfig) -> PreTrainedModel | peft.PeftModel:
	"""베이스 모델을 불러와 학습 방식(full · decoder · lora)에 맞게 준비해요.

	Args:
		config: 학습 설정.

	Returns:
		학습할 모델. lora 면 어댑터를 붙인 PeftModel 이에요.
	"""
	# transformers v5 는 저장된 형식(turbo 는 fp16) 그대로 불러와서, fp32 입력과 어긋나고
	# 옵티마이저도 fp16 으로 돌아요. 가중치는 fp32 로 두고 계산만 bf16 으로 해요
	model = WhisperForConditionalGeneration.from_pretrained(config.base_model, dtype=torch.float32)
	model.config.apply_spec_augment = config.augment.spec_augment
	model.config.use_cache = False
	# Whisper 전용 생성 설정이라 GenerationConfig 타입에는 없어요
	model.generation_config.language = config.language  # pyright: ignore[reportAttributeAccessIssue]
	model.generation_config.task = 'transcribe'  # pyright: ignore[reportAttributeAccessIssue]
	model.generation_config.forced_decoder_ids = None  # pyright: ignore[reportAttributeAccessIssue]
	if config.method == 'decoder':
		model.freeze_encoder()
	if config.method != 'lora':
		return model
	lora = peft.LoraConfig(
		r=config.lora.r,
		lora_alpha=config.lora.alpha,
		lora_dropout=config.lora.dropout,
		target_modules=config.lora.targets,
	)
	return peft.get_peft_model(model, lora)


def _cer_metric(
	processor: WhisperProcessor, dev_rows: list[ClipRow], rulebook_path: Path
) -> Callable[[EvalPrediction], dict[str, float]]:
	"""에폭마다 dev CER 을 재는 함수를 만들어요.

	Args:
		processor: 예측 토큰을 문장으로 바꿀 Whisper 프로세서.
		dev_rows: dev 클립 목록 (정답 비교용, 평가 순서와 같아요).
		rulebook_path: 정규화에 쓸 규칙서 경로.

	Returns:
		Trainer 의 compute_metrics 에 넘길 함수. {"cer": 값} 을 돌려줘요.
	"""
	rulebook = load_rulebook(rulebook_path)

	def compute(pred: EvalPrediction) -> dict[str, float]:
		"""예측 토큰을 문장으로 풀어 dev CER 을 재요."""
		pad_id = processor.tokenizer.pad_token_id
		ids = np.where(pred.predictions == -100, pad_id, pred.predictions)
		hyps = processor.batch_decode(ids, skip_special_tokens=True)
		overall, _ = score(dev_rows, hyps, rulebook)
		return {'cer': overall.cer}

	return compute


def _training_args(
	config: TrainConfig, out_dir: Path, seed: int, bench: bool
) -> Seq2SeqTrainingArguments:
	"""Trainer 학습 인자를 만들어요. bench 면 평가 · 저장 없이 20스텝만 돌게 해요.

	Args:
		config: 학습 설정.
		out_dir: 체크포인트를 저장할 폴더.
		seed: 랜덤 시드.
		bench: 예상 시간만 잴지.

	Returns:
		Seq2SeqTrainer 학습 인자.
	"""
	schedule = 'no' if bench else 'epoch'
	precision = train_precision(accelerator())
	return Seq2SeqTrainingArguments(
		output_dir=str(out_dir),
		seed=seed,
		num_train_epochs=config.epochs,
		max_steps=BENCH_STEPS if bench else -1,
		learning_rate=config.learning_rate,
		warmup_steps=config.warmup,
		# 4060(8GB)에서 배치를 키우면 OOM 이 나서, 누적으로 실질 배치를 맞춰요
		per_device_train_batch_size=config.batch_size,
		per_device_eval_batch_size=config.batch_size,
		gradient_accumulation_steps=config.grad_accum,
		activation_checkpointing=True,
		activation_checkpointing_kwargs={'use_reentrant': False},
		bf16=precision.bf16,
		optim=precision.optim,
		dataloader_pin_memory=precision.pin_memory,
		eval_strategy=schedule,
		save_strategy=schedule,
		load_best_model_at_end=not bench,
		metric_for_best_model='cer',
		greater_is_better=False,
		# 최고 1개 + 마지막 1개(이어서 학습용)만 남겨요
		save_total_limit=2,
		predict_with_generate=True,
		generation_max_length=225,
		logging_steps=1 if bench else 10,
		report_to='none',
		disable_tqdm=True,
		remove_unused_columns=False,
		label_names=['labels'],
	)


def _build_trainer(
	config: TrainConfig, seed: int, out_dir: Path, bench: bool, progress: JsonProgress
) -> Seq2SeqTrainer:
	"""모델 · 데이터 · 채점 함수 · 진행 콜백을 묶어 Trainer 를 만들어요.

	Args:
		config: 학습 설정.
		seed: 랜덤 시드. 모델 초기화(LoRA 가중치 등) 전에 먼저 맞춰요.
		out_dir: 체크포인트를 저장할 폴더.
		bench: 예상 시간만 잴지.
		progress: 진행 줄을 내보낼 콜백.

	Returns:
		바로 train() 을 부를 수 있는 Trainer.
	"""
	transformers.set_seed(seed)
	if torch.cuda.is_available():
		# Windows · WSL 드라이버는 넘친 VRAM 을 시스템 RAM 으로 넘겨 OOM 대신 수십 배 느려져요.
		# 지금 비어 있는 실제 VRAM 을 상한으로 걸어 OOM 을 내야 워커가 배치를 줄여 다시 해요.
		free, total = torch.cuda.mem_get_info()
		torch.cuda.set_per_process_memory_fraction(free / total)
	say(f'모델 불러오는 중: {config.base_model} ({config.method})')
	processor = WhisperProcessor.from_pretrained(
		config.base_model, language=config.language, task='transcribe'
	)
	model = build_model(config)
	train_rows = load_manifest(data_path(config.train_manifest))
	dev_rows = load_manifest(data_path(config.dev_manifest))
	say(f'데이터: 학습 {len(train_rows):,}개 · dev {len(dev_rows):,}개 클립')
	trainer = Seq2SeqTrainer(
		model=model,
		args=_training_args(config, out_dir, seed, bench),
		data_collator=SpeechCollator(processor, model.config.decoder_start_token_id),
		train_dataset=ClipDataset(train_rows, processor, config.augment),
		eval_dataset=ClipDataset(dev_rows, processor),
		processing_class=processor,
		compute_metrics=_cer_metric(processor, dev_rows, data_path(config.rulebook)),
		callbacks=[progress],
	)
	# 기본 출력기는 사람용 로그를 표준 출력에 섞어서 빼요
	trainer.remove_callback(PrinterCallback)
	return trainer


def _write_env(run_dir: Path, config: TrainConfig, seed: int) -> None:
	"""재현에 필요한 실행 환경을 run 폴더의 env.json 에 남겨요.

	Args:
		run_dir: run 폴더.
		config: 학습 설정 (그대로 같이 남겨요).
		seed: 랜덤 시드.
	"""
	env = {
		'seed': seed,
		'python': sys.version.split()[0],
		'platform': platform.platform(),
		'torch': torch.__version__,
		'cuda': torch.version.cuda,
		'device': accelerator(),
		'transformers': transformers.__version__,
		'peft': peft.__version__,
		'gpu': device_name(accelerator()),
		'config': config.model_dump(),
	}
	(run_dir / 'env.json').write_text(
		json.dumps(env, indent=2, ensure_ascii=False), encoding='utf-8'
	)


def train(config: TrainConfig, run_dir: Path, seed: int, resume: bool = False) -> Path:
	"""학습을 끝까지 돌리고 dev CER 이 가장 좋은 모델을 final/ 에 저장해요.

	run 폴더에는 env.json · metrics.jsonl · checkpoints/(최고 + 마지막) · final/ 이 생겨요.

	Args:
		config: 학습 설정.
		run_dir: 결과를 남길 run 폴더 (예: experiments/exp-001/runs/seed-1).
		seed: 랜덤 시드.
		resume: checkpoints/ 의 마지막 체크포인트에서 이어서 학습할지. 모델 · 옵티마이저 ·
			스텝 · 난수 상태를 모두 되살려요. epochs 를 늘려 더 학습할 때도 써요.

	Returns:
		final 폴더 경로. lora 면 어댑터만 들어 있어요.

	Raises:
		ValueError: resume 인데 checkpoints/ 에 체크포인트가 없을 때.
	"""
	run_dir.mkdir(parents=True, exist_ok=True)
	_write_env(run_dir, config, seed)
	progress = JsonProgress(run_dir / 'metrics.jsonl')
	trainer = _build_trainer(config, seed, run_dir / 'checkpoints', False, progress)
	trainer.train(resume_from_checkpoint=resume)
	final = run_dir / 'final'
	say('dev CER 이 가장 좋은 모델을 final 에 저장 중')
	trainer.save_model(str(final))
	return final


def bench(config: TrainConfig, seed: int) -> dict[str, float]:
	"""20스텝만 학습해 스텝당 시간 · VRAM 을 재고 전체 학습 시간을 예상해요. 결과는 저장하지 않아요.

	Args:
		config: 학습 설정.
		seed: 랜덤 시드.

	Returns:
		s_per_step(스텝당 초) · full_steps(전체 스텝 수) · eta_s(예상 초) · vram_gb(최고 VRAM).
	"""
	progress = JsonProgress(None)
	with tempfile.TemporaryDirectory() as out_dir:
		trainer = _build_trainer(config, seed, Path(out_dir), True, progress)
		trainer.train()
	samples = len(load_manifest(data_path(config.train_manifest)))
	full_steps = math.ceil(samples / (config.batch_size * config.grad_accum) * config.epochs)
	per_step = progress.seconds_per_step(BENCH_STEPS)
	return {
		's_per_step': round(per_step, 2),
		'full_steps': full_steps,
		'eta_s': round(per_step * full_steps),
		'vram_gb': _vram_gb(),
	}
