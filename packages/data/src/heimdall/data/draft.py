"""정답이 없는(new) 클립에 오픈 Whisper 모델로 AI 초안을 달아요.

사람은 초안을 고쳐서 confirmed 로 바꿔요. 상용 STT API 는 쓰지 않아요 (정답 초안 규칙).
"""

import json
from typing import Final, NamedTuple

import numpy as np
import torch
from transformers import PreTrainedTokenizerBase, WhisperForConditionalGeneration, WhisperProcessor
from transformers.generation.utils import GenerateEncoderDecoderOutput

from heimdall.core.config import data_path
from heimdall.core.data import SAMPLE_RATE, load_audio
from heimdall.core.device import accelerator, half_dtype
from heimdall.data.db import connect
from heimdall.data.records import ClipRecord, load_clips, update_clips

DRAFT_MODEL: Final = 'openai/whisper-large-v3'
"""초안 기본 모델. 학습 베이스(turbo)보다 크고 정확해서 초안 품질이 좋아요."""

PUNCTUATION: Final = ' .,?!…~·"'
"""자신감 계산에서 빼는 문장부호와 띄어쓰기."""


class Draft(NamedTuple):
	"""클립 하나의 AI 초안.

	Attributes:
		text: 받아쓴 문장.
		confidence: 글자 토큰 확률의 평균 (0~1). 글자 토큰이 없으면 None 이에요.
		words: (낱말, 그 낱말 토큰 중 가장 낮은 확률). 한 토큰만 틀려도 낱말이 틀려서
			최솟값을 써요.
	"""

	text: str
	confidence: float | None
	words: list[tuple[str, float]]


def _letter_probs(tokens: list[tuple[int, float, bool]]) -> list[float]:
	"""글자 토큰의 확률만 골라요. 문장부호뿐이면 전부 돌려줘요.

	Args:
		tokens: (토큰 id, 확률, 글자 토큰인지).

	Returns:
		확률 목록. 비지 않아요.
	"""
	return [p for _, p, letter in tokens if letter] or [p for _, p, _ in tokens]


def _to_draft(tokenizer: PreTrainedTokenizerBase, ids: list[int], probs: list[float]) -> Draft:
	"""생성한 토큰과 확률로 초안을 만들어요.

	Args:
		tokenizer: Whisper 토크나이저.
		ids: 생성한 토큰 id (패딩 포함).
		probs: ids 와 같은 길이의 토큰 확률.

	Returns:
		초안.
	"""
	# 끝 · 패딩 · 언어 · 시간 같은 특수 토큰은 eos 뒤 번호라, 그 앞 번호만 글자 토큰이에요
	eos = tokenizer.eos_token_id
	if not isinstance(eos, int):
		raise TypeError(f'토크나이저에 끝 토큰 번호가 없어요: {eos!r}')
	pairs = [(i, p) for i, p in zip(ids, probs, strict=True) if i < eos]
	if not pairs:
		return Draft('', None, [])
	pieces = tokenizer.batch_decode([[i] for i, _ in pairs])
	# 문장부호는 채점 때 지워지는데 모델이 자주 망설여서, 자신감 계산에서는 빼요
	letters = [piece.strip(PUNCTUATION) != '' for piece in pieces]
	groups: list[list[tuple[int, float, bool]]] = []
	names = tokenizer.convert_ids_to_tokens([i for i, _ in pairs])
	for name, (i, p), letter in zip(names, pairs, letters, strict=True):
		# 바이트 BPE 는 띄어쓰기로 시작하는 토큰 앞에 Ġ 를 붙여서, 거기서 새 낱말이 시작돼요
		if not groups or name.startswith('Ġ'):
			groups.append([])
		groups[-1].append((i, p, letter))
	spelled = tokenizer.batch_decode([[i for i, _, _ in group] for group in groups])
	words = [
		(word.strip(), round(min(_letter_probs(group)), 3))
		for word, group in zip(spelled, groups, strict=True)
	]
	text = tokenizer.batch_decode([[i for i, _ in pairs]])[0].strip()
	kept = _letter_probs([(i, p, letter) for (i, p), letter in zip(pairs, letters, strict=True)])
	confidence = round(sum(kept) / len(kept), 3)
	return Draft(text, confidence, [word for word in words if word[0]])


def _load(model_name: str) -> tuple[WhisperForConditionalGeneration, WhisperProcessor]:
	"""초안 모델과 프로세서를 불러요. GPU(cuda · mps)가 있으면 fp16 으로 올려요.

	Args:
		model_name: Hugging Face 모델 이름이나 폴더.

	Returns:
		(모델, 프로세서).
	"""
	device = accelerator()
	# ctranslate2 휠이 CUDA 12 용이라 torch(CUDA 13) 환경의 GPU 에서는 faster-whisper 대신 써요.
	# Apple GPU(mps)도 ctranslate2 가 못 써서 같은 이유로 transformers 로 돌려요
	model = WhisperForConditionalGeneration.from_pretrained(
		model_name, dtype=half_dtype(device), device_map=device
	)
	return model, WhisperProcessor.from_pretrained(model_name)


@torch.inference_mode()
def transcribe_batch(
	model: WhisperForConditionalGeneration,
	processor: WhisperProcessor,
	audios: list[np.ndarray],
	language: str,
) -> list[Draft]:
	"""30초 이하 음성 여러 개를 한 번에 받아쓰고, 토큰 확률로 문장 · 낱말 신뢰도를 같이 내요.

	Args:
		model: Whisper 모델.
		processor: 같은 모델의 프로세서.
		audios: 16kHz 모노 음성 목록.
		language: 인식 언어 코드.

	Returns:
		음성마다 초안.
	"""
	features = processor.feature_extractor(
		audios, sampling_rate=SAMPLE_RATE, return_tensors='pt'
	).input_features
	out = model.generate(
		features.to(model.device, model.dtype),
		language=language,
		task='transcribe',
		num_beams=1,
		return_dict_in_generate=True,
		output_scores=True,
	)
	# return_dict_in_generate 를 줬으니 늘 이 모양이에요. 타입 검사기에 알려 주려고 확인해요
	if not isinstance(out, GenerateEncoderDecoderOutput):
		raise TypeError(f'generate 결과가 예상과 달라요: {type(out).__name__}')
	# GenerationMixin 메서드인데 Whisper 타입 정의에서 안 보여요
	scores = model.compute_transition_scores(  # pyright: ignore[reportAttributeAccessIssue]
		out.sequences, out.scores, normalize_logits=True
	)
	probs = scores.exp().float()
	# sequences 앞에는 시작 · 언어 토큰이 붙어 있어서, 확률이 있는 뒤쪽 토큰만 맞춰 봐요
	tokens = out.sequences[:, -probs.shape[1] :]
	return [
		_to_draft(processor.tokenizer, row.tolist(), row_probs.tolist())
		for row, row_probs in zip(tokens, probs, strict=True)
	]


def _draft_records(
	model: WhisperForConditionalGeneration,
	processor: WhisperProcessor,
	records: list[ClipRecord],
	language: str,
	batch_size: int,
) -> int:
	"""new 클립에 초안을 달아요. records 안의 값을 바로 바꿔요.

	Args:
		model: Whisper 모델.
		processor: 같은 모델의 프로세서.
		records: 녹음 하나의 클립 기록.
		language: 인식 언어 코드.
		batch_size: 한 번에 받아쓸 클립 수.

	Returns:
		초안을 단 클립 수.
	"""
	pending = [record for record in records if record.status == 'new']
	for first in range(0, len(pending), batch_size):
		batch = pending[first : first + batch_size]
		audios = [load_audio(data_path(record.clip)) for record in batch]
		for record, draft in zip(
			batch, transcribe_batch(model, processor, audios, language), strict=True
		):
			record.text, record.confidence, record.words = draft
			record.status = 'draft'
	return len(pending)


def draft_all(
	model_name: str = DRAFT_MODEL, language: str = 'ko', batch_size: int = 8
) -> dict[str, int]:
	"""모든 녹음의 new 클립에 초안을 달아요. 녹음 하나를 끝낼 때마다 저장하고 진행률을 내요.

	Args:
		model_name: 초안 모델 이름이나 폴더.
		language: 인식 언어 코드.
		batch_size: 한 번에 받아쓸 클립 수.

	Returns:
		초안을 단 녹음 수와 클립 수.
	"""
	with connect() as conn:
		rows = conn.execute(
			"SELECT DISTINCT audio FROM clip WHERE status = 'new' ORDER BY audio"
		).fetchall()
	todo = [row['audio'] for row in rows]
	if not todo:
		return {'audio': 0, 'clips': 0}
	model, processor = _load(model_name)
	clips = 0
	for step, audio in enumerate(todo, start=1):
		records = load_clips(audio)
		clips += _draft_records(model, processor, records, language, batch_size)
		update_clips([r for r in records if r.status == 'draft'])
		print(json.dumps({'step': step, 'of': len(todo)}), flush=True)
	return {'audio': len(todo), 'clips': clips}
