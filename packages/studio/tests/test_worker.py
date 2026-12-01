"""작업 큐 · 워커 테스트. CLI 대신 짧은 파이썬 스크립트를 돌려요."""

import json
import sys
import threading
import time
from pathlib import Path

import pytest

from heimdall.studio.db import connect
from heimdall.studio.experiments import ExperimentInput, create_experiment
from heimdall.studio.jobs import KINDS, DatasetInput, Kind, cancel, claim, enqueue
from heimdall.studio.worker import finish, log_path, work


def _script(*lines: str, code: int = 0, sleep: float = 0) -> Kind:
	"""JSON 줄을 내고 끝나는 가짜 dataset 작업 종류를 만들어요.

	Args:
		lines: 표준 출력에 낼 줄.
		code: 종료 코드.
		sleep: 줄 사이에 쉴 시간(초).

	Returns:
		작업 종류.
	"""
	body = f'import sys, time\nfor line in {list(lines)!r}:\n\tprint(line, flush=True)\n'
	body += f'\ttime.sleep({sleep})\nsys.exit({code})\n'
	return Kind(DatasetInput, 'cpu', lambda _job: [sys.executable, '-c', body])


def _add(kind: str = 'dataset', data: dict | None = None) -> int:
	"""작업 하나를 줄 세워요.

	Args:
		kind: 작업 종류.
		data: 작업 입력.

	Returns:
		작업 id.
	"""
	with connect() as conn:
		return enqueue(conn, kind, data or {'name': 'data-v1', 'evalset': 'eval-v1'})


def _row(job_id: int) -> dict:
	"""작업 줄을 읽어요.

	Args:
		job_id: 작업 id.

	Returns:
		작업 줄.
	"""
	with connect() as conn:
		row = conn.execute('SELECT * FROM job WHERE id = %s', (job_id,)).fetchone()
	assert row is not None
	return row


@pytest.mark.usefixtures('data_root')
def test_worker_keeps_progress_result_and_log(monkeypatch: pytest.MonkeyPatch) -> None:
	"""진행률 줄 · 마지막 결과 줄을 남기고, 출력은 로그 파일에 남아요."""
	lines = ('{"step": 1, "of": 2}', 'not json', '{"clips": 3}')
	monkeypatch.setitem(KINDS, 'dataset', _script(*lines))
	job_id = _add()
	work('cpu', once=True)
	row = _row(job_id)
	assert (row['status'], row['result'], row['attempts']) == ('done', {'clips': 3}, 1)
	assert row['progress'] == {'step': 1, 'of': 2}
	assert 'not json' in log_path(job_id).read_text(encoding='utf-8')


@pytest.mark.usefixtures('data_root')
def test_failure_keeps_cli_error(monkeypatch: pytest.MonkeyPatch) -> None:
	"""CLI 가 {"error": ...} 를 내고 1 로 끝나면 그 메시지로 실패해요."""
	monkeypatch.setitem(KINDS, 'dataset', _script('{"error": "ValueError: 없음"}', code=1))
	job_id = _add()
	work('cpu', once=True)
	assert (_row(job_id)['status'], _row(job_id)['error']) == ('failed', 'ValueError: 없음')


@pytest.mark.usefixtures('data_root')
def test_cancel_stops_running_process(monkeypatch: pytest.MonkeyPatch) -> None:
	"""돌고 있는 작업을 취소하면 워커가 프로세스를 멈추고 canceled 로 남겨요."""
	steps = [json.dumps({'step': n, 'of': 100}) for n in range(100)]
	monkeypatch.setitem(KINDS, 'dataset', _script(*steps, sleep=0.2))
	job_id = _add()
	worker = threading.Thread(target=work, args=('cpu', True))
	worker.start()
	while _row(job_id)['status'] == 'queued':
		time.sleep(0.1)
	assert cancel(job_id)
	worker.join(timeout=15)
	assert not worker.is_alive()
	assert _row(job_id)['status'] == 'canceled'
	assert not cancel(job_id)


@pytest.mark.usefixtures('data_root')
def test_stale_job_is_taken_again_then_given_up() -> None:
	"""heartbeat 가 끊긴 작업은 다시 꺼내고, 여러 번 끊기면 실패로 끝내요."""
	job_id = _add()
	with connect() as conn:
		conn.execute(
			"UPDATE job SET status = 'running', attempts = 1,"
			" heartbeat = now() - interval '5 minutes' WHERE id = %s",
			(job_id,),
		)
	again = claim('cpu')
	assert again is not None
	assert (again['id'], again['attempts']) == (job_id, 2)
	with connect() as conn:
		conn.execute(
			"UPDATE job SET attempts = 3, heartbeat = now() - interval '5 minutes' WHERE id = %s",
			(job_id,),
		)
	assert claim('cpu') is None
	assert _row(job_id)['status'] == 'failed'


@pytest.mark.usefixtures('data_root')
def test_gpu_jobs_run_one_at_a_time() -> None:
	"""GPU 작업이 돌고 있으면 다음 GPU 작업은 꺼내지 않아요. CPU 작업은 상관없어요."""
	first = _add('draft', {})
	_add('draft', {})
	cpu = _add()
	taken = claim('gpu')
	assert taken is not None
	assert taken['id'] == first
	assert claim('gpu') is None
	cpu_job = claim('cpu')
	assert cpu_job is not None
	assert cpu_job['id'] == cpu


def _experiment(root: Path, batch_size: int = 4) -> int:
	"""학습 실험 하나를 만들어요 (버전 파일은 빈 파일로 둬요).

	Args:
		root: 데이터 폴더.
		batch_size: 배치 크기.

	Returns:
		실험 id.
	"""
	for path in ('datasets/d/manifest.jsonl', 'evalsets/e/dev.jsonl', 'rulebooks/v1.yaml'):
		(root / path).parent.mkdir(parents=True, exist_ok=True)
		(root / path).touch()
	(root / 'datasets/d/info.json').write_text('{"evalset": "e"}', encoding='utf-8')
	request = ExperimentInput(
		base_model='openai/whisper-tiny',
		dataset='d',
		evalset='e',
		rulebook='v1',
		settings={'batch_size': batch_size},
	)
	return create_experiment(request)['id']


def test_train_result_becomes_model_and_oom_retries_smaller(data_root: Path) -> None:
	"""학습이 끝나면 run · 모델 버전을 남기고, GPU 메모리가 모자라면 배치를 반으로 다시 해요."""
	experiment = _experiment(data_root)
	first = _add('train', {'experiment': experiment, 'seed': 1})
	job = claim('gpu')
	assert job is not None
	assert finish(job, 1, {'error': 'OutOfMemoryError: CUDA out of memory'}) == 'failed'
	retry = claim('gpu')
	assert retry is not None
	assert retry['id'] != first
	assert retry['input']['batch_size'] == 2
	assert retry['input']['grad_accum'] == 32
	assert retry['input']['resume']

	assert finish(retry, 0, {'done': '/runs/seed-1/final'}) == 'done'
	with connect() as conn:
		run = conn.execute('SELECT * FROM run').fetchone()
		model = conn.execute('SELECT * FROM model_version').fetchone()
	assert run is not None
	assert model is not None
	assert (run['status'], run['final']) == ('done', '/runs/seed-1/final')
	assert (model['kind'], model['run']) == ('lora', run['id'])


@pytest.mark.usefixtures('data_root')
def test_evaluate_result_becomes_scores() -> None:
	"""채점 결과는 전체(env 빈 줄) · 녹음 환경별 점수로 남아요."""
	cer = {'cer': 0.1, 'low': 0.05, 'high': 0.15, 'clips': 10}
	_add('evaluate', {'model': 'm', 'evalset': 'e', 'rulebook': 'v1'})
	job = claim('gpu')
	assert job is not None
	clip = {'clip': 'a.wav', 'env': 'meeting', 'ref': '네', 'hyp': '내', 'errors': 1, 'chars': 1}
	result = {'engine': 'ct2', 'overall': cer, 'by_env': {'meeting': cer}, 'clips': [clip]}
	assert finish(job, 0, result) == 'done'
	with connect() as conn:
		scores = conn.execute('SELECT env, split, cer FROM score ORDER BY env').fetchall()
		clips = conn.execute('SELECT clip, env, ref, hyp, errors, chars FROM eval_clip').fetchall()
		stored = conn.execute('SELECT result FROM job WHERE id = %s', (job['id'],)).fetchone()
	assert scores == [
		{'env': '', 'split': 'dev', 'cer': 0.1},
		{'env': 'meeting', 'split': 'dev', 'cer': 0.1},
	]
	assert clips == [clip]
	assert stored is not None
	assert 'clips' not in stored['result']
