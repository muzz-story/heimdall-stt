"""공개 패키지: 모델 버전 하나를 Hugging Face 에 올릴 zip 으로 묶어요.

넣는 것: 모델 파일, 모델 카드(README.md · 학습 레시피 · 평가 결과), NOTICE(Whisper MIT 고지 · 화자
분리 엔진 출처 · 데이터 출처 장부), recipe/(config.yaml · env.lock · 규칙서). 학습 데이터(음성 ·
정답)는 넣지 않아요. GPU 라이브러리(cuDNN · cuBLAS)도 넣지 않고 설치 안내만 적어요 (NVIDIA 약관).
"""

import json
import zipfile
from collections import Counter
from dataclasses import dataclass
from pathlib import Path
from typing import Final

import psycopg
from fastapi import APIRouter
from fastapi.responses import FileResponse
from psycopg.rows import DictRow

import heimdall.core
from heimdall.core.config import TrainConfig, data_path, load_config
from heimdall.studio.cloud import export_file
from heimdall.studio.db import connect
from heimdall.studio.experiments import experiment_dir
from heimdall.studio.jobs import PublishInput, enqueue

LICENSE: Final = 'mit'
"""모델 카드에 적는 라이선스."""
# shortcut: 베이스(Whisper) 라이선스를 따라 MIT 로 적어요. 공개 라이선스를 따로 정하면 고르게 바꿔요

SKIP: Final = frozenset({'training_args.bin'})
"""넣지 않는 모델 파일. 학습 인자 pickle 은 쓰는 데 필요 없고, 허깅페이스가 위험 파일로 표시해요."""

STORED: Final = frozenset({'.bin', '.safetensors'})
"""압축하지 않는 파일. 가중치는 거의 줄지 않아요."""

SPLITS: Final = {
	'dev': 'dev (고르기)',
	'general': '일반 성능',
	'longform': '긴 파일',
	'test': 'test (최종)',
}
"""모델 카드 점수 표의 split 이름. 이 순서로 보여줘요."""

MIT_TEXT: Final = """MIT License

Copyright (c) 2022 OpenAI

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
"""
"""Whisper(github.com/openai/whisper) 라이선스 원문."""

NOTICE: Final = """{name}

이 모델은 아래 것들을 바탕으로 만들었어요.

1. 베이스 모델: {base} (OpenAI Whisper)
   https://github.com/openai/whisper

{mit}

2. 학습 · 고르기(dev) 데이터 (출처 장부). 이 패키지에 음성 · 정답은 들어 있지 않아요.

{sources}

3. 화자 분리 (선택, heimdall-serve[diarize]). 이 패키지에는 들어 있지 않아요.
   - pyannote/speaker-diarization-community-1 · CC-BY-4.0 · pyannoteAI
     https://huggingface.co/pyannote/speaker-diarization-community-1
   - pyannote.audio · MIT · Hervé Bredin

4. GPU 로 돌릴 때 필요한 NVIDIA 라이브러리(cuDNN · cuBLAS)는 NVIDIA 약관에 따라 넣지 않았어요.
   https://developer.nvidia.com/cudnn 에서 직접 설치해요.
"""
"""NOTICE 틀."""

USAGE: Final = {
	'ct2': """```python
from faster_whisper import WhisperModel

model = WhisperModel('<사용자>/{name}', device='cpu', compute_type='default')
segments, _ = model.transcribe('audio.wav', language='{language}', vad_filter=True)
print(' '.join(segment.text for segment in segments))
```

CTranslate2 형식이라 [faster-whisper](https://github.com/SYSTRAN/faster-whisper) 로 불러요.
GPU 로 돌리려면 CUDA 12 · cuDNN 9 를 따로 설치해요.""",
	'hf': """```python
from transformers import pipeline

asr = pipeline('automatic-speech-recognition', model='<사용자>/{name}')
print(asr('audio.wav', generate_kwargs={{'language': '{language}'}})['text'])
```""",
}
"""형식별 쓰는 법. CT2 변환 모델은 faster-whisper, 그 밖에는 transformers 예요."""


@dataclass
class Release:
	"""공개 패키지에 넣을 것.

	Attributes:
		model: 모델 버전 (id · kind · path).
		experiment: 모델을 학습한 실험 (id · dataset · evalset · rulebook · seeds · note).
		seed: 모델을 학습한 시드.
		config: 실험 학습 설정.
		scores: 이 모델의 점수 (split 순서, 원본 점수 base 포함).
		sources: 학습 · dev 출처 (id · kind · license · train · dev 클립 수).
		test_opens: 평가셋 test 를 연 횟수 (모든 모델).
	"""

	model: dict
	experiment: dict
	seed: int
	config: TrainConfig
	scores: list[dict]
	sources: list[dict]
	test_opens: int

	@property
	def name(self) -> str:
		"""패키지 · 허깅페이스 저장소 이름 (heimdall-exp-001-ct2-int8)."""
		return f'heimdall-exp-{self.experiment["id"]:03d}-{self.model["kind"]}'

	@property
	def files(self) -> list[Path]:
		"""넣을 모델 파일 (이름 순서)."""
		folder = Path(self.model['path'])
		paths = (path for path in sorted(folder.rglob('*')) if path.is_file())
		return [path for path in paths if path.name not in SKIP]


def _origin(conn: psycopg.Connection[DictRow], model_id: int) -> tuple[dict, dict]:
	"""모델 버전과, 합치기 · 변환을 거슬러 올라가 학습한 run 을 찾아요.

	Raises:
		LookupError: 모델 버전이 없을 때.
		ValueError: LoRA 어댑터이거나 학습 기록(run)이 없는 모델일 때.
	"""
	select = 'SELECT * FROM model_version WHERE id = %s'
	model = conn.execute(select, (model_id,)).fetchone()
	if model is None:
		raise LookupError(f'모델 버전 {model_id} 이 없어요')
	if model['kind'] == 'lora':
		raise ValueError('LoRA 어댑터는 혼자 쓸 수 없어요. 9단계에서 합친 뒤 묶어요')
	current = model
	while current is not None and current['run'] is None and current['parent'] is not None:
		current = conn.execute(select, (current['parent'],)).fetchone()
	if current is None or current['run'] is None:
		raise ValueError(f'모델 버전 {model_id} 은 학습 기록이 없어요')
	run = conn.execute('SELECT * FROM run WHERE id = %s', (current['run'],)).fetchone()
	if run is None:
		raise LookupError(f'run {current["run"]} 이 없어요')
	return dict(model), dict(run)


def _scores(
	conn: psycopg.Connection[DictRow], model_id: int, base: str, evalset: str
) -> list[dict]:
	"""이 모델 · 원본의 실험 평가셋 점수예요 (split 마다 마지막 것)."""
	rows = conn.execute(
		'SELECT DISTINCT ON (model_version, split) model_version, split, cer, low, high, clips'
		" FROM score WHERE evalset = %s AND env = ''"
		' AND (model_version = %s OR (model = %s AND model_version IS NULL))'
		' ORDER BY model_version, split, id DESC',
		(evalset, model_id, base),
	).fetchall()
	bases = {row['split']: row for row in rows if row['model_version'] is None}
	mine = {row['split']: row for row in rows if row['model_version'] is not None}
	return [{**mine[split], 'base': bases.get(split)} for split in SPLITS if split in mine]


def _count(path: str) -> Counter[str]:
	"""manifest 의 출처별 클립 수예요."""
	lines = data_path(path).read_text(encoding='utf-8').splitlines()
	return Counter(
		json.loads(line).get('source') or '(출처 없음)' for line in lines if line.strip()
	)


def _sources(conn: psycopg.Connection[DictRow], config: TrainConfig) -> list[dict]:
	"""학습 · dev 에 쓴 출처를 출처 장부와 이어요."""
	train, dev = _count(config.train_manifest), _count(config.dev_manifest)
	ids = sorted(set(train) | set(dev))
	ledger = {
		row['id']: row
		for row in conn.execute('SELECT * FROM source WHERE id = ANY(%s)', (ids,)).fetchall()
	}
	return [
		{
			'id': source,
			'kind': ledger.get(source, {}).get('kind', '?'),
			'license': ledger.get(source, {}).get('license', '출처 장부에 없어요'),
			'train': train[source],
			'dev': dev[source],
		}
		for source in ids
	]


def _test_opens(evalset: str) -> int:
	"""평가셋 test 를 연 횟수예요 (코어가 남기는 test-access.jsonl 줄 수)."""
	access = data_path('evalsets') / evalset / 'test-access.jsonl'
	if not access.exists():
		return 0
	return sum(1 for line in access.read_text(encoding='utf-8').splitlines() if line.strip())


def plan_release(model_id: int) -> Release:
	"""모델 버전에서 공개 패키지에 넣을 것을 정해요.

	Args:
		model_id: 모델 버전 id.

	Returns:
		넣을 것.

	Raises:
		LookupError: 모델 버전이 없을 때.
		ValueError: LoRA 어댑터이거나 학습 기록이 없는 모델일 때.
		FileNotFoundError: 모델 폴더가 없을 때.
	"""
	with connect() as conn:
		model, run = _origin(conn, model_id)
		experiment = conn.execute(
			'SELECT id, dataset, evalset, rulebook, seeds, note FROM experiment WHERE id = %s',
			(run['experiment'],),
		).fetchone()
		if experiment is None:
			raise LookupError(f'실험 {run["experiment"]} 이 없어요')
		config = load_config(experiment_dir(experiment['id']) / 'config.yaml')
		evalset = experiment['evalset']
		release = Release(
			model=model,
			experiment=dict(experiment),
			seed=run['seed'],
			config=config,
			scores=_scores(conn, model_id, config.base_model, evalset),
			sources=_sources(conn, config),
			test_opens=_test_opens(evalset),
		)
	if not Path(model['path']).is_dir():
		raise FileNotFoundError(f'모델 폴더가 없어요: {model["path"]}')
	return release


def _percent(row: dict | None) -> str:
	"""점수 한 칸: CER (95% 범위)."""
	if row is None:
		return '-'
	return f'{row["cer"]:.1%} ({row["low"]:.1%}~{row["high"]:.1%})'


def _score_table(release: Release) -> str:
	"""모델 카드의 CER 표예요."""
	if not release.scores:
		return '아직 채점하지 않았어요.'
	evalset, base = release.experiment['evalset'], release.config.base_model
	lines = [f'| 평가셋 {evalset} | 이 모델 | 원본 {base} | 클립 |', '|---|---|---|---|']
	lines += [
		f'| {SPLITS[r["split"]]} | {_percent(r)} | {_percent(r["base"])} | {r["clips"]} |'
		for r in release.scores
	]
	note = '\n\nCER 은 전사 규칙서로 정규화한 뒤 글자 단위로 쟀고, 괄호는 부트스트랩 95% 범위예요.'
	if any(row['split'] == 'test' for row in release.scores):
		note += f' test 는 지금까지 {release.test_opens}번 열었어요 (모든 모델 합계).'
	return '\n'.join(lines) + note


def _recipe(release: Release) -> str:
	"""모델 카드의 학습 레시피예요."""
	c, e = release.config, release.experiment
	augment = [
		'SpecAugment' if c.augment.spec_augment else '',
		f'속도 {c.augment.speed[0]}~{c.augment.speed[1]}' if c.augment.speed else '',
		f'잡음 섞기 {c.augment.noise.prob:.0%}' if c.augment.noise else '',
		f'전화 음질 {c.augment.phone:.0%}' if c.augment.phone else '',
	]
	lines = [
		f'- 베이스: `{c.base_model}` · 방식: {c.method}'
		+ (f' (r={c.lora.r}, alpha={c.lora.alpha})' if c.method == 'lora' else ''),
		f'- 에폭 {c.epochs} · 학습률 {c.learning_rate:g} · 워밍업 {c.warmup:g}'
		f' · 배치 {c.batch_size} × 누적 {c.grad_accum}',
		f'- 증강: {" · ".join(part for part in augment if part) or "없음"}',
		f'- 데이터셋 `{e["dataset"]}` · 평가셋 `{e["evalset"]}` · 규칙서 `{e["rulebook"]}`'
		f' · 시드 {release.seed} (실험 시드 {e["seeds"]})',
		f'- 학습 코어 heimdall-core {heimdall.core.__version__}.'
		' 설정 · 패키지 버전 · 규칙서는 `recipe/` 에 있어요',
	]
	return '\n'.join(lines)


def _data_table(release: Release) -> str:
	"""모델 카드의 데이터 출처 표예요."""
	lines = ['| 출처 | 종류 | 라이선스 | 학습 클립 | dev 클립 |', '|---|---|---|---|---|']
	lines += [
		f'| {s["id"]} | {s["kind"]} | {s["license"]} | {s["train"]} | {s["dev"]} |'
		for s in release.sources
	]
	return '\n'.join(lines) + '\n\n학습 데이터(음성 · 정답)는 이 저장소에 들어 있지 않아요.'


def model_card(release: Release) -> str:
	"""허깅페이스 모델 카드(README.md)예요."""
	ct2 = release.model['kind'].startswith('ct2')
	tags = ['whisper', 'heimdall', *(['ctranslate2'] if ct2 else [])]
	front = [
		'---',
		f'language: {release.config.language}',
		f'license: {LICENSE}',
		f'base_model: {release.config.base_model}',
		f'library_name: {"ctranslate2" if ct2 else "transformers"}',
		'pipeline_tag: automatic-speech-recognition',
		'tags:',
		*(f'- {tag}' for tag in tags),
		'---',
	]
	note = f'\n\n{release.experiment["note"]}' if release.experiment.get('note') else ''
	language = release.config.language
	usage = USAGE['ct2' if ct2 else 'hf'].format(name=release.name, language=language)
	sections = [
		f'# {release.name}\n\n`{release.config.base_model}` 을 `{language}` 음성으로 더 학습한'
		f' 받아쓰기 모델이에요 (형식 {release.model["kind"]}).{note}',
		f'## 결과 (CER)\n\n{_score_table(release)}',
		f'## 쓰는 법\n\n{usage}',
		f'## 학습 레시피\n\n{_recipe(release)}',
		f'## 학습 데이터\n\n{_data_table(release)}',
		'## 라이선스 · 고지\n\n베이스 모델 · 데이터 · 화자 분리 엔진의 출처는 `NOTICE` 에 있어요.',
	]
	return '\n'.join(front) + '\n\n' + '\n\n'.join(sections) + '\n'


def notice(release: Release) -> str:
	"""NOTICE 예요: Whisper 고지 · 데이터 출처 장부 · 화자 분리 엔진 출처."""
	sources = '\n'.join(
		f'   - {s["id"]} ({s["kind"]}) · {s["license"]} · 학습 {s["train"]} · dev {s["dev"]} 클립'
		for s in release.sources
	)
	mit = '\n'.join(f'   {line}' if line else '' for line in MIT_TEXT.splitlines())
	return NOTICE.format(
		name=release.name, base=release.config.base_model, mit=mit, sources=sources
	)


def recipe_files(release: Release) -> dict[str, Path]:
	"""recipe/ 에 넣을 파일: 실험 config.yaml · env.lock · 규칙서."""
	folder = experiment_dir(release.experiment['id'])
	rulebook = data_path(release.config.rulebook)
	return {
		'recipe/config.yaml': folder / 'config.yaml',
		'recipe/env.lock': folder / 'env.lock',
		f'recipe/{rulebook.name}': rulebook,
	}


def build_release(model_id: int, out: Path) -> dict:
	"""모델 버전을 공개 패키지 zip 으로 묶어요.

	Args:
		model_id: 모델 버전 id.
		out: 만들 zip 경로.

	Returns:
		zip 경로(done) · 크기 · 저장소 이름 · 넣은 파일 수.
	"""
	release = plan_release(model_id)
	folder = Path(release.model['path'])
	out.parent.mkdir(parents=True, exist_ok=True)
	part = out.with_suffix('.part')
	with zipfile.ZipFile(part, 'w', zipfile.ZIP_DEFLATED) as pack:
		for path in release.files:
			stored = zipfile.ZIP_STORED if path.suffix in STORED else zipfile.ZIP_DEFLATED
			pack.write(path, path.relative_to(folder).as_posix(), compress_type=stored)
		for name, path in recipe_files(release).items():
			pack.write(path, name)
		pack.writestr('README.md', model_card(release))
		pack.writestr('NOTICE', notice(release))
		count = len(pack.infolist())
	part.replace(out)
	return {'done': str(out), 'bytes': out.stat().st_size, 'name': release.name, 'files': count}


router = APIRouter(prefix='/api')
"""공개 패키지 엔드포인트 묶음."""


@router.get('/models/{model_id}/publish')
def preview_release(model_id: int) -> dict:
	"""묶기 전에 저장소 이름 · 모델 카드 · NOTICE · 파일 목록을 보여줘요."""
	release = plan_release(model_id)
	folder = Path(release.model['path'])
	files = [
		{'name': path.relative_to(folder).as_posix(), 'bytes': path.stat().st_size}
		for path in release.files
	]
	files += [
		{'name': name, 'bytes': path.stat().st_size} for name, path in recipe_files(release).items()
	]
	return {
		'model': model_id,
		'name': release.name,
		'card': model_card(release),
		'notice': notice(release),
		'files': files,
		'sources': release.sources,
	}


@router.post('/models/{model_id}/publish')
def add_release(model_id: int) -> dict:
	"""공개 패키지 만들기 작업을 줄 세워요."""
	plan_release(model_id)  # 묶을 수 없는 모델은 줄 세우기 전에 알려줘요
	with connect() as conn:
		return {'job': enqueue(conn, 'publish_pack', PublishInput(model_version=model_id))}


@router.get('/publish-packs/{job_id}')
def download_release(job_id: int) -> FileResponse:
	"""만든 공개 패키지 zip 을 내려받아요."""
	return export_file(job_id, 'publish_pack')
