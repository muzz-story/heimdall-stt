"""실험(학습 레시피) 만들기와 비교.

실험 하나 = config.yaml + 데이터셋 · 평가셋 · 규칙서 버전 + env.lock + 시드 목록. 하나라도 없으면
만들지 않아요. 폴더는 experiments/exp-NNN/ 이고, 학습 run 은 그 아래 runs/seed-N/ 에 생겨요.
"""

import json
from importlib import metadata
from pathlib import Path
from typing import Annotated, Literal

import yaml
from psycopg.types.json import Jsonb
from pydantic import BaseModel, Field

from heimdall.core.config import TrainConfig, data_path
from heimdall.core.i18n import t
from heimdall.studio.db import ACTOR, connect
from heimdall.studio.settings import studio_language

Name = Annotated[str, Field(pattern=r'^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$')]
"""API 로 받는 버전 · 출처 이름 (예: eval-v1, data-v1, own-rec). 폴더 경로가 되므로 영문 · 숫자 ·
`. _ -` 만 받아서 `..` · `/` 로 데이터 폴더 밖을 가리키지 못하게 해요."""


class ExperimentInput(BaseModel):
	"""새 실험 요청.

	Attributes:
		base_model: 시작할 모델 (예: openai/whisper-large-v3-turbo).
		method: 학습 방식 (full · decoder · lora).
		dataset: 학습 데이터셋 버전 (datasets/<이름>).
		evalset: 평가셋 버전 (evalsets/<이름>). dev 로 최고 모델을 골라요.
		rulebook: 전사 규칙서 버전 (rulebooks/<이름>.yaml).
		seeds: 돌릴 시드. 중요한 비교는 3개를 써요.
		parent: 비교할 부모 실험 id. 바꾼 것을 자동으로 계산해요.
		settings: config.yaml 의 나머지 값 (epochs · learning_rate · lora 등).
		note: 메모.
	"""

	base_model: str
	method: Literal['full', 'decoder', 'lora'] = 'lora'
	dataset: Name
	evalset: Name
	rulebook: Name
	seeds: list[int] = Field(default=[1], min_length=1)
	parent: int | None = None
	settings: dict[str, object] = Field(default_factory=dict)
	note: str = ''


def experiment_dir(experiment_id: int) -> Path:
	"""실험 폴더 경로를 돌려줘요.

	Args:
		experiment_id: 실험 id.

	Returns:
		experiments/exp-NNN 의 실제 경로.
	"""
	return data_path('experiments') / f'exp-{experiment_id:03d}'


def flatten(value: object, prefix: str = '') -> dict[str, object]:
	"""중첩된 설정을 점으로 이은 키 하나짜리 dict 로 펴요.

	Args:
		value: 설정 값.
		prefix: 앞에 붙일 키.

	Returns:
		예: {'lora.r': 16, 'epochs': 3}.
	"""
	if not isinstance(value, dict):
		return {prefix: value}
	flat: dict[str, object] = {}
	for key, item in value.items():
		flat.update(flatten(item, f'{prefix}.{key}' if prefix else str(key)))
	return flat


def diff(a: dict[str, object], b: dict[str, object]) -> list[dict[str, object]]:
	"""두 설정에서 값이 다른 키를 찾아요.

	Args:
		a: 앞 설정.
		b: 뒤 설정.

	Returns:
		키 이름 순서로 [{'key', 'a', 'b'}]. 한쪽에만 있는 키는 다른 쪽 값이 None 이에요.
	"""
	flat_a, flat_b = flatten(a), flatten(b)
	keys = sorted(set(flat_a) | set(flat_b))
	return [
		{'key': key, 'a': flat_a.get(key), 'b': flat_b.get(key)}
		for key in keys
		if flat_a.get(key) != flat_b.get(key)
	]


def _config(request: ExperimentInput) -> TrainConfig:
	"""요청을 학습 코어 설정으로 만들고, 가리키는 버전 파일이 다 있는지 확인해요.

	Args:
		request: 실험 요청.

	Returns:
		검사를 통과한 설정.

	Raises:
		FileNotFoundError: 데이터셋 · 평가셋 dev · 규칙서 파일이 없을 때.
		ValueError: 데이터셋이 다른 평가셋에 맞춰 만들어졌을 때.
		pydantic.ValidationError: 설정 값이 잘못됐을 때.
	"""
	config = TrainConfig.model_validate(
		{
			# 화면이 언어를 따로 주지 않으면 스튜디오 언어로 학습해요 (config.yaml 에 남아요)
			'language': studio_language(),
			**request.settings,
			'base_model': request.base_model,
			'method': request.method,
			'train_manifest': f'datasets/{request.dataset}/manifest.jsonl',
			'dev_manifest': f'evalsets/{request.evalset}/dev.jsonl',
			'rulebook': f'rulebooks/{request.rulebook}.yaml',
		}
	)
	# 재현할 수 없는 실험은 기록할 가치가 없어서, 버전 파일이 없으면 만들지 않아요
	for path in (config.train_manifest, config.dev_manifest, config.rulebook):
		if not data_path(path).exists():
			raise FileNotFoundError(t(f'{path} 가 없어요', f'{path} is missing'))
	# 데이터셋은 만들 때 고른 평가셋의 화자만 빼요.
	# 다른 평가셋과 짝지으면 그 평가셋의 test 화자가 학습에 섞일 수 있어요
	info = data_path(f'datasets/{request.dataset}/info.json')
	made_for = json.loads(info.read_text(encoding='utf-8')).get('evalset') if info.exists() else ''
	if made_for != request.evalset:
		raise ValueError(
			t(
				f'데이터셋 {request.dataset} 은 평가셋 {made_for} 에 맞춰 만들었어요.'
				f' {request.evalset} 와 같이 쓰면 평가 화자가 학습에 섞일 수 있어요',
				f'Dataset {request.dataset} was made for eval set {made_for}.'
				f' Using it with {request.evalset} could leak eval speakers into training',
			)
		)
	return config


def env_lock() -> str:
	"""지금 설치된 파이썬 패키지와 버전을 `이름==버전` 줄로 돌려줘요.

	Returns:
		이름 순서로 정렬한 env.lock 내용.
	"""
	pins = {f'{d.metadata["Name"]}=={d.version}' for d in metadata.distributions()}
	return '\n'.join(sorted(pins, key=str.lower)) + '\n'


def create_experiment(request: ExperimentInput) -> dict:
	"""실험을 기록하고 config.yaml · env.lock 을 써요.

	Args:
		request: 실험 요청.

	Returns:
		실험 id · 폴더 · 부모와 비교해 바꾼 것.

	Raises:
		LookupError: 부모 실험이 없을 때.
		FileNotFoundError: 데이터셋 · 평가셋 dev · 규칙서 파일이 없을 때.
	"""
	config = _config(request).model_dump(mode='json')
	with connect() as conn:
		changes: list[dict[str, object]] = []
		if request.parent is not None:
			parent = conn.execute(
				'SELECT config FROM experiment WHERE id = %s', (request.parent,)
			).fetchone()
			if parent is None:
				raise LookupError(
					t(
						f'부모 실험 {request.parent} 이 없어요',
						f'No parent experiment {request.parent}',
					)
				)
			changes = diff(parent['config'], config)
		row = conn.execute(
			'INSERT INTO experiment'
			' (parent, changes, config, dataset, evalset, rulebook, seeds, note, created_by)'
			' VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s) RETURNING id',
			(
				request.parent,
				Jsonb(changes),
				Jsonb(config),
				request.dataset,
				request.evalset,
				request.rulebook,
				Jsonb(request.seeds),
				request.note,
				ACTOR.get(),
			),
		).fetchone()
		assert row is not None
		folder = experiment_dir(row['id'])
		folder.mkdir(parents=True)
		(folder / 'config.yaml').write_text(
			yaml.safe_dump(config, allow_unicode=True, sort_keys=False), encoding='utf-8'
		)
		(folder / 'env.lock').write_text(env_lock(), encoding='utf-8')
	return {'id': row['id'], 'folder': str(folder), 'changes': changes}
