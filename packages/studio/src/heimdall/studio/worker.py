"""워커: 작업을 꺼내 CLI 를 따로 된 프로세스로 돌리고, 진행률 · 결과를 DB 에 남겨요.

CLI 는 진행률을 표준 출력에 JSON 한 줄씩, 결과를 마지막 줄에 JSON 하나로 내요. 워커는 그 줄을
그대로 job.progress · job.result 에 적고, 표준 출력 · 오류는 logs/jobs/<작업 id>.log 에 남겨요.
학습 코어는 DB 를 모르므로, 학습 · 채점 · 변환 결과(run · score · model_version)는 워커가 적어요.
"""

import json
import logging
import queue
import shlex
import subprocess
import threading
import time
from collections.abc import Callable, Iterable
from pathlib import Path
from typing import IO, Final

import psycopg
from psycopg.rows import DictRow
from psycopg.types.json import Jsonb

from heimdall.core.config import data_path
from heimdall.studio.db import ACTOR, connect
from heimdall.studio.jobs import KINDS, ConvertInput, Resource, TrainInput, beat, claim, enqueue
from heimdall.studio.settings import key_env

IDLE_SECONDS: Final = 1.0
"""할 일이 없을 때 다시 볼 간격, 그리고 출력이 없을 때 취소를 확인할 간격."""

BEAT_SECONDS: Final = 2.0
"""heartbeat · 진행률을 DB 에 남기는 간격."""

Hook = Callable[[psycopg.Connection[DictRow], dict, str, dict], None]
"""작업이 끝난 뒤 결과를 기록하는 함수 (연결, 작업 줄, 끝난 상태, 마지막 JSON 줄)."""


def log_path(job_id: int) -> Path:
	"""작업 로그 파일 경로를 돌려줘요.

	Args:
		job_id: 작업 id.

	Returns:
		logs/jobs/<작업 id>.log 의 실제 경로.
	"""
	return data_path('logs') / 'jobs' / f'{job_id}.log'


def _read(stream: Iterable[str], lines: queue.Queue[str | None]) -> None:
	"""출력을 한 줄씩 큐에 넣고, 끝나면 None 을 넣어요.

	Args:
		stream: 프로세스 표준 출력.
		lines: 줄을 받을 큐.
	"""
	for line in stream:
		lines.put(line)
	lines.put(None)


def json_object(line: str) -> dict | None:
	"""JSON 객체 줄이면 풀어서 돌려줘요.

	Args:
		line: 출력 한 줄.

	Returns:
		dict. JSON 객체가 아니면 None.
	"""
	try:
		value = json.loads(line)
	except json.JSONDecodeError:
		return None
	return value if isinstance(value, dict) else None


def _follow(job_id: int, proc: subprocess.Popen[str], log: IO[str]) -> dict | None:
	"""프로세스 출력을 따라가며 로그 · 진행률을 남기고, 취소되면 프로세스를 멈춰요.

	Args:
		job_id: 작업 id.
		proc: 실행 중인 프로세스.
		log: 로그 파일.

	Returns:
		마지막 JSON 줄 (CLI 의 결과 또는 오류). 없으면 None.
	"""
	lines: queue.Queue[str | None] = queue.Queue()
	threading.Thread(target=_read, args=(proc.stdout, lines), daemon=True).start()
	last: dict | None = None
	progress: dict | None = None
	next_beat = 0.0
	while (line := _next(lines)) is not None:
		parsed = json_object(line) if line else None
		if line:
			log.write(line)
			log.flush()
		if parsed is not None:
			last = parsed
			progress = parsed if 'step' in parsed else progress
		if time.monotonic() >= next_beat:
			# 화면이 취소를 누르면 job 상태가 canceled 로 바뀌어 있어요
			if not beat(job_id, progress):
				proc.terminate()
			progress = None
			next_beat = time.monotonic() + BEAT_SECONDS
	return last


def _next(lines: queue.Queue[str | None]) -> str | None:
	"""다음 줄을 기다려요. IDLE_SECONDS 동안 없으면 빈 문자열을 돌려줘서 취소를 확인하게 해요.

	Args:
		lines: 출력 줄 큐.

	Returns:
		다음 줄, 빈 문자열(아직 없음), 또는 None(출력 끝).
	"""
	try:
		return lines.get(timeout=IDLE_SECONDS)
	except queue.Empty:
		return ''


def _new_model(
	conn: psycopg.Connection[DictRow], kind: str, path: str, run: int | None, parent: int | None
) -> int:
	"""모델 버전을 기록해요.

	Args:
		conn: 열린 연결.
		kind: 모델 종류 (lora · full · decoder · merged · ct2-int8 등).
		path: 모델 폴더.
		run: 이 모델을 만든 학습 run id.
		parent: 이 모델을 만든 원래 모델 버전 id.

	Returns:
		모델 버전 id.
	"""
	row = conn.execute(
		'INSERT INTO model_version (kind, path, run, parent) VALUES (%s, %s, %s, %s) RETURNING id',
		(kind, path, run, parent),
	).fetchone()
	assert row is not None
	return row['id']


def _retry_smaller(conn: psycopg.Connection[DictRow], i: TrainInput) -> None:
	"""GPU 메모리가 모자라 죽은 학습을 배치를 반으로 줄여 마지막 체크포인트부터 다시 줄 세워요.

	기울기 누적을 두 배로 늘려서 실질 배치(배치 × 누적)는 그대로예요.

	Args:
		conn: 열린 연결.
		i: 죽은 학습의 입력.
	"""
	row = conn.execute('SELECT config FROM experiment WHERE id = %s', (i.experiment,)).fetchone()
	assert row is not None
	batch = i.batch_size or row['config']['batch_size']
	accum = i.grad_accum or row['config']['grad_accum']
	if batch > 1:
		retry = i.model_copy(update={'batch_size': batch // 2, 'grad_accum': accum * 2})
		enqueue(conn, 'train', retry.model_copy(update={'resume': True}))


def _on_train(conn: psycopg.Connection[DictRow], job: dict, status: str, result: dict) -> None:
	"""학습 run 상태를 적고, 끝났으면 final 모델을 모델 버전으로 기록해요."""
	i = TrainInput.model_validate(job['input'])
	run = conn.execute(
		'UPDATE run SET status = %s, final = %s WHERE experiment = %s AND seed = %s'
		" RETURNING id, (SELECT config->>'method' FROM experiment WHERE id = run.experiment)"
		' AS method',
		(status, result.get('done'), i.experiment, i.seed),
	).fetchone()
	assert run is not None
	if status == 'done':
		_new_model(conn, run['method'], result['done'], run['id'], None)
	elif status == 'failed' and 'OutOfMemoryError' in str(result.get('error')):
		_retry_smaller(conn, i)


def _on_evaluate(conn: psycopg.Connection[DictRow], job: dict, status: str, result: dict) -> None:
	"""채점 결과를 전체 · 녹음 환경별 점수와 클립별 결과로 기록해요."""
	if status != 'done':
		return
	i = job['input']
	rows = [('', result['overall']), *result['by_env'].items()]
	with conn.cursor() as cursor:
		cursor.executemany(
			'INSERT INTO score (job, model, model_version, evalset, split, env, engine, cer, low,'
			' high, clips) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)',
			[
				(
					*(job['id'], i['model'], i.get('model_version'), i['evalset'], i['split'], env),
					*(result['engine'], cer['cer'], cer['low'], cer['high'], cer['clips']),
				)
				for env, cer in rows
			],
		)
		cursor.executemany(
			'INSERT INTO eval_clip (job, clip, env, ref, hyp, errors, chars)'
			' VALUES (%s, %s, %s, %s, %s, %s, %s)',
			[
				(job['id'], c['clip'], c['env'], c['ref'], c['hyp'], c['errors'], c['chars'])
				for c in result.get('clips', [])
			],
		)


def _on_merge(conn: psycopg.Connection[DictRow], job: dict, status: str, result: dict) -> None:
	"""합친 모델을 모델 버전으로 기록해요."""
	if status == 'done':
		_new_model(conn, 'merged', result['done'], None, job['input']['model_version'])


def _on_convert(conn: psycopg.Connection[DictRow], job: dict, status: str, result: dict) -> None:
	"""변환한 모델을 기록하고, 평가셋을 줬으면 이어서 dev 채점을 줄 세워요."""
	if status != 'done':
		return
	i = ConvertInput.model_validate(job['input'])
	model = _new_model(conn, f'ct2-{i.quantization}', result['done'], None, i.model_version)
	if i.evalset and i.rulebook:
		enqueue(
			conn,
			'evaluate',
			{
				'model': result['done'],
				'evalset': i.evalset,
				'rulebook': i.rulebook,
				'model_version': model,
			},
		)


def _on_cloud_result(
	conn: psycopg.Connection[DictRow], job: dict, status: str, result: dict
) -> None:
	"""클라우드에서 학습한 시드를 run · 모델 버전으로 기록하고, 이 PC 의 dev 로 다시 채점해요.

	Raises:
		ValueError: 이 PC 에서 이미 학습을 마친 시드일 때.
	"""
	if status != 'done':
		return
	experiment = conn.execute(
		'UPDATE experiment SET location = %s WHERE id = %s RETURNING config, evalset, rulebook',
		('cloud', result['experiment']),
	).fetchone()
	assert experiment is not None
	for run in result['runs']:
		row = conn.execute(
			"INSERT INTO run (experiment, seed, status, final) VALUES (%s, %s, 'done', %s)"
			" ON CONFLICT (experiment, seed) DO UPDATE SET status = 'done', final = EXCLUDED.final"
			" WHERE run.status <> 'done' RETURNING id",
			(result['experiment'], run['seed'], run['final']),
		).fetchone()
		if row is None:
			raise ValueError(f'seed-{run["seed"]} 는 이미 학습을 마친 기록이 있어요')
		model = _new_model(conn, experiment['config']['method'], run['final'], row['id'], None)
		enqueue(
			conn,
			'evaluate',
			{
				'model': run['final'],
				'evalset': experiment['evalset'],
				'rulebook': experiment['rulebook'],
				'model_version': model,
			},
		)


HOOKS: Final[dict[str, Hook]] = {
	'train': _on_train,
	'evaluate': _on_evaluate,
	'merge': _on_merge,
	'convert': _on_convert,
	'cloud_result': _on_cloud_result,
}
"""작업 종류 → 끝난 뒤 결과를 기록하는 함수."""


def finish(job: dict, code: int, last: dict | None) -> str:
	"""작업을 끝난 상태로 바꾸고 결과를 기록해요.

	취소된 작업은 상태를 그대로 둬요. 결과 기록이 실패하면 작업을 실패로 바꿔요.

	Args:
		job: 작업 줄.
		code: 프로세스 종료 코드.
		last: 마지막 JSON 줄.

	Returns:
		끝난 상태 (done · failed · canceled).
	"""
	result = last or {}
	done = code == 0 and last is not None and 'error' not in last
	status = 'done' if done else 'failed'
	error = None if done else str(result.get('error') or f'종료 코드 {code}')
	hook = HOOKS.get(job['kind'])
	# 이어서 줄 서는 작업(재시도 · 채점)도 처음 시작한 사람 이름을 물려받아요
	ACTOR.set(job.get('created_by'))
	# 클립별 채점 결과는 eval_clip 에 따로 둬요. job 줄에 넣으면 작업 목록이 무거워져요
	evaluate = job['kind'] == 'evaluate'
	summary = {key: value for key, value in result.items() if not (evaluate and key == 'clips')}
	with connect() as conn:
		row = conn.execute(
			'UPDATE job SET status = %s, result = %s, error = %s, finished = now()'
			" WHERE id = %s AND status = 'running' RETURNING id",
			(status, Jsonb(summary) if done else None, error, job['id']),
		).fetchone()
		status = status if row else 'canceled'
		if hook is None:
			return status
		try:
			with conn.transaction():
				hook(conn, job, status, result)
		except (psycopg.Error, LookupError, ValueError, AssertionError) as e:
			conn.execute(
				"UPDATE job SET status = 'failed', error = %s WHERE id = %s",
				(f'결과를 기록하지 못했어요: {type(e).__name__}: {e}', job['id']),
			)
			return 'failed'
	return status


def run_job(job: dict) -> str:
	"""작업 하나를 끝까지 돌려요.

	Args:
		job: 꺼낸 작업 줄.

	Returns:
		끝난 상태 (done · failed · canceled).
	"""
	try:
		argv = KINDS[job['kind']].argv(job)
	except (LookupError, ValueError, OSError) as e:
		return finish(job, 1, {'error': f'{type(e).__name__}: {e}'})
	path = log_path(job['id'])
	path.parent.mkdir(parents=True, exist_ok=True)
	with path.open('a', encoding='utf-8') as log:
		log.write(f'$ {shlex.join(argv)}\n')
		log.flush()
		proc = subprocess.Popen(
			argv,
			stdout=subprocess.PIPE,
			stderr=log,
			text=True,
			encoding='utf-8',
			errors='replace',
			# 화면에서 넣은 키(HF_TOKEN 등)를 작업이 환경변수로 받아요
			env=key_env(),
		)
		last = _follow(job['id'], proc, log)
		code = proc.wait()
	return finish(job, code, last)


LOG: Final = logging.getLogger('heimdall.studio.worker')
"""운영 로그."""


def work(resource: Resource, once: bool = False) -> None:
	"""작업을 계속 꺼내 돌려요. 꺼낼 때 · 끝날 때 JSON 한 줄씩 내요.

	Args:
		resource: 이 워커가 맡는 자원. GPU 워커는 하나만 띄워요.
		once: True 면 할 일이 없을 때 끝나요 (테스트 · 한 번 돌리기용).
	"""
	while True:
		job = claim(resource)
		if job is None:
			if once:
				return
			time.sleep(IDLE_SECONDS)
			continue
		print(json.dumps({'job': job['id'], 'kind': job['kind']}), flush=True)
		started_by = job.get('created_by') or '-'
		LOG.info(
			'job-%s %s 시작 (%s, 시작한 사람 %s)', job['id'], job['kind'], resource, started_by
		)
		status = run_job(job)
		print(json.dumps({'job': job['id'], 'status': status}), flush=True)
		level = logging.WARNING if status == 'failed' else logging.INFO
		LOG.log(level, 'job-%s %s %s', job['id'], job['kind'], status)
