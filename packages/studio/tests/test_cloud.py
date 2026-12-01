"""패키지 테스트: 클라우드 학습(묶기 → 가짜 학습 run.sh → result.tgz → 가져오기) · 공개 패키지."""

import json
import os
import shutil
import subprocess
import tarfile
import zipfile
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from heimdall.data.records import Source, save_source
from heimdall.studio.api import app
from heimdall.studio.cloud import RESULT_FILE, build_pack, unpack_result
from heimdall.studio.db import connect
from heimdall.studio.experiments import ExperimentInput, create_experiment
from heimdall.studio.jobs import KINDS, claim, enqueue
from heimdall.studio.publish import build_release
from heimdall.studio.worker import finish

client = TestClient(app, base_url='http://127.0.0.1:8400', client=('127.0.0.1', 50000))
"""테스트용 API 클라이언트."""

FAKE_HEIMDALL = """#!/bin/sh
# 학습 대신 final 폴더만 만들어요: heimdall train <config> --seed <N>
if [ "$1" = train ]; then
	mkdir -p "$(dirname "$2")/runs/seed-$4/final" "$(dirname "$2")/runs/seed-$4/checkpoints"
	echo weights > "$(dirname "$2")/runs/seed-$4/final/model.bin"
fi
echo '{"bench": {}}'
"""
"""PATH 에 먼저 놓는 가짜 학습 코어 명령."""


def _row(clip: str, source: str) -> str:
	return json.dumps({'clip': clip, 'text': '안녕', 'speaker': 's1', 'source': source})


def _experiment(root: Path) -> int:
	"""올려도 되는 출처(own-rec) 2클립 · 막힌 출처(pub) 1클립인 실험을 만들어요."""
	own = Source.model_validate({'kind': 'own', 'license': '본인', 'upload': True})
	save_source('own-rec', own)
	files = {
		'datasets/d/manifest.jsonl': [_row('clips/a.wav', 'own-rec'), _row('clips/p.wav', 'pub')],
		'evalsets/e/dev.jsonl': [_row('clips/b.wav', 'own-rec')],
		'evalsets/e/test.jsonl': [_row('clips/t.wav', 'own-rec')],
	}
	for path, lines in files.items():
		(root / path).parent.mkdir(parents=True, exist_ok=True)
		(root / path).write_text('\n'.join(lines) + '\n', encoding='utf-8')
	(root / 'datasets/d/info.json').write_text('{"evalset": "e"}', encoding='utf-8')
	(root / 'rulebooks').mkdir()
	(root / 'rulebooks/v1.yaml').write_text('rules: []\n', encoding='utf-8')
	(root / 'clips').mkdir()
	for name in 'abpt':
		(root / f'clips/{name}.wav').write_bytes(b'RIFF' + name.encode())
	request = ExperimentInput(
		base_model='openai/whisper-large-v3',
		dataset='d',
		evalset='e',
		rulebook='v1',
		seeds=[1, 2],
		settings={'augment': {'noise': None}},
	)
	return create_experiment(request)['id']


def test_pack_keeps_only_uploadable_clips_and_no_test(data_root: Path) -> None:
	"""막힌 출처 · test split 은 빠지고, 학습 코어 소스 · 설정 · 음성은 들어가요."""
	experiment = _experiment(data_root)
	preview = client.get(f'/api/experiments/{experiment}/cloud-pack').json()
	assert preview['clips'] == {'train': 1, 'dev': 1}
	assert preview['dropped'] == {'pub': 1}
	assert 'heimdall train "$CONFIG"' in preview['run_sh']

	result = build_pack(experiment, data_root / 'exports/pack.zip', audio=True)
	with zipfile.ZipFile(result['done']) as pack:
		names = set(pack.namelist())
		manifest = pack.read('data/datasets/d/manifest.jsonl').decode()
		run_mode = pack.getinfo('run.sh').external_attr >> 16
	assert {'run.sh', 'README.md', 'pack.json', 'heimdall-core/pyproject.toml'} <= names
	assert 'heimdall-core/src/heimdall/core/cli.py' in names
	assert {'data/experiments/exp-001/config.yaml', 'data/experiments/exp-001/env.lock'} <= names
	assert {'data/clips/a.wav', 'data/clips/b.wav', 'data/rulebooks/v1.yaml'} <= names
	assert not {'data/clips/p.wav', 'data/clips/t.wav', 'data/evalsets/e/test.jsonl'} & names
	assert 'p.wav' not in manifest
	assert run_mode == 0o755
	assert result['dropped'] == {'pub': 1}


@pytest.mark.skipif(os.name != 'posix' or not shutil.which('bash'), reason='리눅스용')
def test_run_sh_result_comes_back_as_runs_and_models(data_root: Path, tmp_path: Path) -> None:
	"""run.sh 가 만든 result.tgz 를 가져오면 시드마다 run · 모델 버전 · dev 채점이 생겨요."""
	experiment = _experiment(data_root)
	cloud = tmp_path / 'cloud'
	made = build_pack(experiment, data_root / 'exports/p.zip', audio=False)
	with zipfile.ZipFile(made['done']) as pack:
		pack.extractall(cloud)
	shutil.copytree(data_root / 'clips', cloud / 'data/clips')  # 목록만 묶어서 음성은 직접 올려요
	bin_dir = tmp_path / 'bin'
	bin_dir.mkdir()
	(bin_dir / 'heimdall').write_text(FAKE_HEIMDALL, encoding='utf-8')
	(bin_dir / 'heimdall').chmod(0o755)
	env = {**os.environ, 'PATH': f'{bin_dir}:{os.environ["PATH"]}'}
	subprocess.run(['bash', 'run.sh'], cwd=cloud, env=env, check=True, capture_output=True)

	upload = data_root / 'uploads/u1/result.tgz'
	upload.parent.mkdir(parents=True)
	shutil.copy(cloud / 'result.tgz', upload)
	with tarfile.open(upload) as tar:
		assert not [name for name in tar.getnames() if 'checkpoints' in name]
	with connect() as conn:
		enqueue(conn, 'cloud_result', {'file': str(upload)})
	job = claim('cpu')
	assert job is not None
	unpacked = unpack_result(upload)
	assert [run['seed'] for run in unpacked['runs']] == [1, 2]
	assert (data_root / 'experiments/exp-001/runs/seed-2/final/model.bin').exists()
	assert finish(job, 0, unpacked) == 'done'
	with connect() as conn:
		runs = conn.execute('SELECT seed, status FROM run ORDER BY seed').fetchall()
		models = conn.execute('SELECT kind FROM model_version').fetchall()
		evals = conn.execute("SELECT input FROM job WHERE kind = 'evaluate'").fetchall()
		where = conn.execute('SELECT location FROM experiment').fetchone()
	assert [(run['seed'], run['status']) for run in runs] == [(1, 'done'), (2, 'done')]
	assert [model['kind'] for model in models] == ['lora', 'lora']
	assert {e['input']['split'] for e in evals} == {'dev'}
	assert where == {'location': 'cloud'}
	with pytest.raises(FileExistsError):
		unpack_result(upload)  # 같은 결과를 두 번 넣어도 덮지 않아요


def _tgz(path: Path, files: dict[str, bytes]) -> Path:
	"""주어진 파일로 result.tgz 를 만들어요."""
	path.parent.mkdir(parents=True, exist_ok=True)
	with tarfile.open(path, 'w:gz') as tar:
		for name, data in files.items():
			source = path.parent / 'item'
			source.write_bytes(data)
			tar.add(source, name)
	return path


def test_result_must_match_the_experiment_and_stay_in_runs(data_root: Path) -> None:
	"""설정이 다른 실험의 결과 · 시드 폴더 밖 파일 · result.json 없는 파일은 거절해요."""
	experiment = _experiment(data_root)
	info = json.loads(
		zipfile.ZipFile(build_pack(experiment, data_root / 'exports/p.zip', False)['done']).read(
			'pack.json'
		)
	)
	final = 'experiments/exp-001/runs/seed-1/final/model.bin'
	with pytest.raises(ValueError, match=r'result\.json'):
		unpack_result(_tgz(data_root / 'r1.tgz', {final: b'w'}))
	wrong = {**info, 'config_sha256': 'x'}
	with pytest.raises(ValueError, match='설정이 달라요'):
		unpack_result(_tgz(data_root / 'r2.tgz', {RESULT_FILE: json.dumps(wrong).encode()}))
	outside = {RESULT_FILE: json.dumps(info).encode(), 'experiments/exp-001/config.yaml': b'x'}
	with pytest.raises(ValueError, match='시드 폴더가 아닌'):
		unpack_result(_tgz(data_root / 'r3.tgz', outside))
	unfinished = {RESULT_FILE: json.dumps(info).encode(), 'experiments/exp-001/runs/seed-1/x': b''}
	with pytest.raises(ValueError, match='final 이 없어요'):
		unpack_result(_tgz(data_root / 'r4.tgz', unfinished))
	assert not (data_root / 'experiments/exp-001/runs').exists()
	with pytest.raises(ValueError, match='uploads/'):
		KINDS['cloud_result'].argv({'id': 1, 'input': {'file': str(data_root / 'r4.tgz')}})


@pytest.mark.usefixtures('data_root')
def test_result_upload_is_queued_and_unknown_pack_is_404() -> None:
	"""result.tgz 를 올리면 가져오기 작업이 줄 서고, 없는 패키지는 404 예요."""
	upload = {'file': ('result.tgz', b'x', 'application/gzip')}
	reply = client.post('/api/cloud-results', files=upload)
	with connect() as conn:
		sql = 'SELECT kind, input FROM job WHERE id = %s'
		job = conn.execute(sql, (reply.json()['job'],)).fetchone()
	assert job is not None
	assert job['kind'] == 'cloud_result'
	assert job['input']['file'].endswith('result.tgz')
	assert client.get('/api/cloud-packs/999').status_code == 404
	assert client.get('/api/experiments/999/cloud-pack').status_code == 404


def _models(root: Path, experiment: int) -> dict[str, int]:
	"""실험 시드 1 의 학습 결과(full) · CT2 변환 · LoRA · 학습 기록 없는 모델 버전을 만들어요."""
	final = root / 'experiments/exp-001/runs/seed-1/final'
	ct2 = root / 'models/job-9-ct2-int8'
	for folder, names in (
		(final, ['model.safetensors', 'training_args.bin']),
		(ct2, ['model.bin']),
	):
		folder.mkdir(parents=True)
		for name in [*names, 'config.json']:
			(folder / name).write_bytes(b'{}')
	with connect() as conn:
		run = conn.execute(
			"INSERT INTO run (experiment, seed, status, final) VALUES (%s, 1, 'done', %s)"
			' RETURNING id',
			(experiment, str(final)),
		).fetchone()
		assert run is not None
		sql = 'INSERT INTO model_version (kind, path, run, parent) VALUES (%s, %s, %s, %s)'
		sql += ' RETURNING id'
		ids: dict[str, int] = {}
		for kind, path, run_id, parent in (
			('full', final, run['id'], None),
			('ct2-int8', ct2, None, 'full'),
			('lora', final, run['id'], None),
			('merged', root / 'models/pretest', None, None),
		):
			row = conn.execute(sql, (kind, str(path), run_id, ids.get(parent or ''))).fetchone()
			assert row is not None
			ids[kind] = row['id']
		scores = (
			('ct2', ids['ct2-int8'], 'dev', 0.1),
			('openai/whisper-large-v3', None, 'dev', 0.2),
		)
		scores += (('ct2', ids['ct2-int8'], 'test', 0.15),)
		for model, version, split, cer in scores:
			conn.execute(
				'INSERT INTO score (model, model_version, evalset, split, engine, cer, low, high,'
				" clips) VALUES (%s, %s, 'e', %s, 'transformers', %s, %s, %s, 1)",
				(model, version, split, cer, cer - 0.05, cer + 0.05),
			)
	(root / 'evalsets/e/test-access.jsonl').write_text('{}\n{}\n', encoding='utf-8')
	return ids


def test_publish_pack_has_card_notice_recipe_and_no_data(data_root: Path) -> None:
	"""공개 패키지에는 모델 · 모델 카드 · NOTICE · recipe/ 만 들어가고 데이터 · pickle 은 빠져요."""
	ids = _models(data_root, _experiment(data_root))
	preview = client.get(f'/api/models/{ids["ct2-int8"]}/publish').json()
	assert preview['name'] == 'heimdall-exp-001-ct2-int8'
	card = preview['card']
	assert 'license: mit' in card
	assert 'base_model: openai/whisper-large-v3' in card
	assert 'faster_whisper' in card
	assert '| dev (고르기) | 10.0% (5.0%~15.0%) | 20.0% (15.0%~25.0%) | 1 |' in card
	assert 'test 는 지금까지 2번' in card
	assert {(s['id'], s['train'], s['dev']) for s in preview['sources']} == {
		('own-rec', 1, 1),
		('pub', 1, 0),
	}
	assert 'Copyright (c) 2022 OpenAI' in preview['notice']
	assert 'speaker-diarization-community-1' in preview['notice']

	made = build_release(ids['full'], data_root / 'exports/publish.zip')
	with zipfile.ZipFile(made['done']) as pack:
		names = set(pack.namelist())
		readme = pack.read('README.md').decode()
	assert names == {
		'config.json',
		'model.safetensors',
		'README.md',
		'NOTICE',
		'recipe/config.yaml',
		'recipe/env.lock',
		'recipe/v1.yaml',
	}
	assert 'library_name: transformers' in readme
	assert '아직 채점하지 않았어요' in readme


def test_publish_refuses_adapters_and_untrained_models(data_root: Path) -> None:
	"""LoRA 어댑터 · 학습 기록 없는 모델은 묶지 않고, 줄 세운 작업은 exports/ 에 만들어요."""
	ids = _models(data_root, _experiment(data_root))
	assert client.get(f'/api/models/{ids["lora"]}/publish').status_code == 400
	assert client.get(f'/api/models/{ids["merged"]}/publish').status_code == 400
	assert client.get('/api/models/999/publish').status_code == 404
	assert client.get('/api/publish-packs/999').status_code == 404
	job = client.post(f'/api/models/{ids["ct2-int8"]}/publish').json()['job']
	argv = KINDS['publish_pack'].argv({'id': job, 'input': {'model_version': ids['ct2-int8']}})
	out = data_root / f'exports/publish-model-{ids["ct2-int8"]}-job-{job}.zip'
	assert argv[-3:] == ['publish', str(ids['ct2-int8']), str(out)]
