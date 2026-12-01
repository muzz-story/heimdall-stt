"""모델을 채점해요: 받아쓰기 → 규칙서 정규화 → CER → 부트스트랩 신뢰구간.

Transformers 모델 폴더와 CTranslate2(CT2) 변환 폴더를 둘 다 받아요.
"""

import json
import time
from datetime import UTC, datetime
from pathlib import Path
from typing import TYPE_CHECKING, Final, Literal

import jiwer
import numpy as np
from pydantic import BaseModel

from heimdall.core.config import data_path
from heimdall.core.data import SAMPLE_RATE, ClipRow, load_audio, load_manifest
from heimdall.core.device import accelerator, half_dtype
from heimdall.core.normalize import Rulebook, load_rulebook, normalize

if TYPE_CHECKING:
	from transformers import AutomaticSpeechRecognitionPipeline

Engine = Literal['transformers', 'ct2']
"""받아쓰기 엔진. transformers = 학습 결과 그대로, ct2 = 서빙용 변환 모델."""

BOOTSTRAP_ROUNDS: Final = 1000
PROGRESS_EVERY: Final = 32
"""받아쓴 클립이 이만큼 늘 때마다 진행 줄을 내요 (스튜디오 진행 막대)."""
ADAPTER: Final = 'adapter_config.json'
"""LoRA 어댑터 폴더에만 있는 파일."""
"""신뢰구간을 낼 때 클립을 다시 뽑는 횟수."""


class CerResult(BaseModel):
	"""CER 하나와 95% 신뢰구간.

	Attributes:
		cer: 글자 오류율. 모든 클립의 오류 글자 수 합 ÷ 정답 글자 수 합.
		low: 신뢰구간 아래 끝 (2.5%).
		high: 신뢰구간 위 끝 (97.5%).
		clips: 채점한 클립 수.
	"""

	cer: float
	low: float
	high: float
	clips: int


class ClipResult(BaseModel):
	"""클립 하나의 채점 결과. 화면에서 문장별로 무엇이 틀렸는지 보여줄 때 써요.

	Attributes:
		clip: 데이터 폴더 기준 wav 경로.
		env: 녹음 환경.
		ref: 정규화한 정답.
		hyp: 정규화한 인식 결과.
		errors: 오류 글자 수 (치환 + 삭제 + 삽입).
		chars: 정답 글자 수.
	"""

	clip: str
	env: str
	ref: str
	hyp: str
	errors: int
	chars: int


class EvalReport(BaseModel):
	"""채점 결과 한 건. `heimdall eval` 이 이 모양 그대로 JSON 으로 내보내요.

	Attributes:
		model: 채점한 모델 폴더.
		manifest: 채점에 쓴 manifest (데이터 폴더 기준).
		rulebook: 정규화에 쓴 규칙서 (데이터 폴더 기준).
		engine: 받아쓰기 엔진.
		overall: 전체 CER.
		by_env: 녹음 환경별 CER. env 가 비어 있는 클립은 전체에만 들어가요.
		clips: 클립별 결과 (manifest 순서).
	"""

	model: str
	manifest: str
	rulebook: str
	engine: Engine
	overall: CerResult
	by_env: dict[str, CerResult]
	clips: list[ClipResult] = []


def _edit_counts(ref: str, hyp: str) -> tuple[int, int]:
	"""문장 하나의 오류 글자 수와 정답 글자 수를 세요.

	Args:
		ref: 정규화한 정답.
		hyp: 정규화한 인식 결과.

	Returns:
		(치환 + 삭제 + 삽입 글자 수, 정답 글자 수).
	"""
	# "말 없음" 클립은 정답이 비어 있어서, 뭔가 출력하면 그 글자 수가 모두 오류예요
	if not ref:
		return len(hyp), 0
	out = jiwer.process_characters(ref, hyp)
	return out.substitutions + out.deletions + out.insertions, len(ref)


def cer_with_ci(refs: list[str], hyps: list[str], seed: int = 0) -> CerResult:
	"""CER 과 부트스트랩 95% 신뢰구간을 계산해요.

	클립을 중복을 허용해 다시 뽑아 CER 을 여러 번 재고, 그 분포의 2.5% · 97.5% 를 구간으로 써요.

	Args:
		refs: 정규화한 정답 목록.
		hyps: 정규화한 인식 결과 목록. refs 와 순서 · 길이가 같아야 해요.
		seed: 다시 뽑기에 쓰는 난수 시드. 같으면 구간도 같아요.

	Returns:
		CER 과 신뢰구간.

	Raises:
		ValueError: refs 와 hyps 길이가 다를 때.
	"""
	counts = np.array([_edit_counts(ref, hyp) for ref, hyp in zip(refs, hyps, strict=True)])
	errors, lengths = counts[:, 0], counts[:, 1]
	picks = np.random.default_rng(seed).integers(0, len(refs), (BOOTSTRAP_ROUNDS, len(refs)))
	ratios = errors[picks].sum(axis=1) / np.maximum(lengths[picks].sum(axis=1), 1)
	low, high = np.percentile(ratios, [2.5, 97.5])
	cer = errors.sum() / max(lengths.sum(), 1)
	return CerResult(cer=float(cer), low=float(low), high=float(high), clips=len(refs))


def detect_engine(model_dir: Path) -> Engine:
	"""모델 폴더 안의 파일을 보고 엔진을 정해요.

	Args:
		model_dir: 모델 폴더.

	Returns:
		model.bin 이 있으면 ct2, 아니면 transformers (LoRA 어댑터도 메모리에서 합쳐 transformers).
	"""
	return 'ct2' if (model_dir / 'model.bin').exists() else 'transformers'


def _say(text: str) -> None:
	"""지금 하는 일을 사람이 읽는 한 줄로 내보내요. 스튜디오 화면이 로그의 마지막 줄로 보여줘요."""
	print(text, flush=True)


def _progress(done: int, total: int, start: float) -> None:
	"""받아쓰기 진행 줄을 JSON 한 줄로 내보내요. 워커가 읽어 화면 진행 막대로 보여줘요.

	Args:
		done: 받아쓴 클립 수.
		total: 전체 클립 수.
		start: 받아쓰기를 시작한 시각 (time.monotonic).
	"""
	eta = (time.monotonic() - start) / max(done, 1) * (total - done)
	print(json.dumps({'step': done, 'of': total, 'eta_s': round(eta)}), flush=True)


def _transcribe_ct2(model_dir: Path, audios: list[np.ndarray], language: str) -> list[str]:
	"""CT2 모델(faster-whisper)로 받아써요.

	Args:
		model_dir: CT2 변환 폴더.
		audios: 16kHz 모노 음성 목록.
		language: 인식 언어 코드.

	Returns:
		음성마다 인식한 문장.
	"""
	from faster_whisper import WhisperModel

	# 서빙 목표가 CPU 라 같은 조건으로 재요.
	# ctranslate2 휠은 CUDA 12 용이라 torch(CUDA 13) 환경의 GPU 에서는 돌지도 않아요
	model = WhisperModel(str(model_dir), device='cpu', compute_type='default')
	_say(f'받아쓰는 중: {len(audios):,}개 클립 (CT2 · CPU)')
	texts = []
	start = time.monotonic()
	for audio in audios:
		# 두 엔진 점수를 같은 조건으로 비교하려고 둘 다 greedy 로 풀어요
		segments, _ = model.transcribe(audio, language=language, beam_size=1)
		texts.append(''.join(segment.text for segment in segments))
		if len(texts) % PROGRESS_EVERY == 0 or len(texts) == len(audios):
			_progress(len(texts), len(audios), start)
	return texts


def _asr(model_dir: Path) -> 'AutomaticSpeechRecognitionPipeline':
	"""받아쓰기 pipeline 을 만들어요. LoRA 어댑터면 베이스에 메모리에서만 합쳐요.

	Args:
		model_dir: Transformers 모델 폴더 · LoRA 어댑터 폴더 또는 Hugging Face 모델 이름.

	Returns:
		GPU 가 있으면 GPU 에 올린 pipeline.
	"""
	from transformers import WhisperProcessor, pipeline

	device = accelerator()
	if not (model_dir / ADAPTER).exists():
		return pipeline(
			'automatic-speech-recognition',
			model=str(model_dir),
			dtype=half_dtype(device),
			device=device,
		)
	from heimdall.core.merge import merged_model

	_say('LoRA 어댑터를 베이스 모델에 합치는 중 (메모리에서만)')
	processor = WhisperProcessor.from_pretrained(str(model_dir))
	model = merged_model(model_dir)
	# half_dtype 과 같아요: GPU 는 fp16, CPU 는 fp32 그대로
	if device != 'cpu':
		model = model.half()
	return pipeline(
		'automatic-speech-recognition',
		model=model,
		tokenizer=processor.tokenizer,  # pyright: ignore[reportAttributeAccessIssue]
		feature_extractor=processor.feature_extractor,  # pyright: ignore[reportAttributeAccessIssue]
		device=device,
	)


def _transcribe_hf(model_dir: Path, audios: list[np.ndarray], language: str) -> list[str]:
	"""Transformers 모델로 받아써요. 30초가 넘는 음성은 잘라서 이어 붙여요.

	Args:
		model_dir: Transformers 모델 폴더 · LoRA 어댑터 폴더 또는 Hugging Face 모델 이름.
		audios: 16kHz 모노 음성 목록.
		language: 인식 언어 코드.

	Returns:
		음성마다 인식한 문장.
	"""
	_say(f'모델 불러오는 중: {model_dir}')
	asr = _asr(model_dir)
	_say(f'받아쓰는 중: {len(audios):,}개 클립')
	texts: list[str] = []
	start = time.monotonic()
	# 진행 막대가 움직이게 나눠서 받아써요. 한 번에 넘겨도 안에서는 8개씩 묶어 돌아요
	for first in range(0, len(audios), PROGRESS_EVERY):
		chunk = audios[first : first + PROGRESS_EVERY]
		inputs = [{'raw': audio, 'sampling_rate': SAMPLE_RATE} for audio in chunk]
		outputs = asr(
			inputs,  # pyright: ignore[reportArgumentType]  # 타입 정의와 달리 목록도 한 번에 받아요
			batch_size=8,
			chunk_length_s=30,
			generate_kwargs={'language': language, 'task': 'transcribe', 'num_beams': 1},
		)
		texts += [output['text'] for output in outputs]
		_progress(len(texts), len(audios), start)
	return texts


def transcribe(model_dir: Path, rows: list[ClipRow], language: str) -> list[str]:
	"""클립 목록을 받아써요. 엔진은 모델 폴더를 보고 골라요.

	Args:
		model_dir: Transformers · CT2 모델 폴더 또는 LoRA 어댑터 폴더.
		rows: 받아쓸 클립 목록.
		language: 인식 언어 코드.

	Returns:
		클립마다 인식한 문장 (rows 와 같은 순서).
	"""
	_say(f'음성 읽는 중: {len(rows):,}개 클립')
	audios = [load_audio(data_path(row.clip)) for row in rows]
	if detect_engine(model_dir) == 'ct2':
		return _transcribe_ct2(model_dir, audios, language)
	return _transcribe_hf(model_dir, audios, language)


def score(
	rows: list[ClipRow], hyps: list[str], rulebook: Rulebook
) -> tuple[CerResult, dict[str, CerResult]]:
	"""인식 결과를 정규화해서 전체 CER 과 녹음 환경별 CER 을 내요.

	Args:
		rows: 정답이 담긴 클립 목록.
		hyps: 클립마다 인식한 문장 (rows 와 같은 순서).
		rulebook: 정답과 인식 결과에 똑같이 적용할 규칙서.

	Returns:
		(전체 CER, 환경 이름 → CER).
	"""
	refs = [normalize(row.text, rulebook) for row in rows]
	hyps = [normalize(hyp, rulebook) for hyp in hyps]
	by_env = {}
	for env in sorted({row.env for row in rows if row.env}):
		picked = [i for i, row in enumerate(rows) if row.env == env]
		by_env[env] = cer_with_ci([refs[i] for i in picked], [hyps[i] for i in picked])
	return cer_with_ci(refs, hyps), by_env


def clip_results(rows: list[ClipRow], hyps: list[str], rulebook: Rulebook) -> list[ClipResult]:
	"""클립마다 정규화한 정답 · 인식 결과와 오류 글자 수를 내요.

	Args:
		rows: 정답이 담긴 클립 목록.
		hyps: 클립마다 인식한 문장 (rows 와 같은 순서).
		rulebook: 정답과 인식 결과에 똑같이 적용할 규칙서.

	Returns:
		클립별 결과 (rows 와 같은 순서).
	"""
	results = []
	for row, raw in zip(rows, hyps, strict=True):
		ref, hyp = normalize(row.text, rulebook), normalize(raw, rulebook)
		errors, chars = _edit_counts(ref, hyp)
		results.append(
			ClipResult(clip=row.clip, env=row.env, ref=ref, hyp=hyp, errors=errors, chars=chars)
		)
	return results


def _record_test_access(manifest_path: Path, model_dir: Path) -> None:
	"""test split 을 연 시각과 모델을 manifest 옆 test-access.jsonl 에 한 줄 남겨요.

	Args:
		manifest_path: test manifest 경로.
		model_dir: 채점한 모델 폴더.
	"""
	# 공개 보고서에 test 를 몇 번 열었는지 적어야 해서 열 때마다 남겨요
	record = {'at': datetime.now(UTC).isoformat(), 'model': str(model_dir)}
	with (manifest_path.parent / 'test-access.jsonl').open('a', encoding='utf-8') as log:
		log.write(json.dumps(record) + '\n')


def evaluate_model(model_dir: Path, manifest: str, rulebook: str, language: str) -> EvalReport:
	"""모델 하나를 manifest 하나로 채점해요. test split 이면 열람 기록도 남겨요.

	Args:
		model_dir: Transformers · CT2 모델 폴더 또는 LoRA 어댑터 폴더.
		manifest: 데이터 폴더 기준 manifest 경로.
		rulebook: 데이터 폴더 기준 규칙서 경로.
		language: 인식 언어 코드.

	Returns:
		채점 결과.

	Raises:
		ValueError: 16kHz 가 아닌 클립이 있을 때.
	"""
	manifest_path = data_path(manifest)
	if manifest_path.stem == 'test':
		_record_test_access(manifest_path, model_dir)
	rows = load_manifest(manifest_path)
	hyps = transcribe(model_dir, rows, language)
	_say('채점 중: 정규화 · CER · 신뢰구간')
	book = load_rulebook(data_path(rulebook))
	overall, by_env = score(rows, hyps, book)
	return EvalReport(
		model=str(model_dir),
		manifest=manifest,
		rulebook=rulebook,
		engine=detect_engine(model_dir),
		overall=overall,
		by_env=by_env,
		clips=clip_results(rows, hyps, book),
	)
