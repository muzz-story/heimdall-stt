"""스튜디오 API 테스트 (FastAPI TestClient)."""

from pathlib import Path
from types import SimpleNamespace

import numpy as np
import pytest
import soundfile as sf
from fastapi.testclient import TestClient

from heimdall.core.data import SAMPLE_RATE
from heimdall.data.records import AudioFile, ClipRecord, add_audio
from heimdall.studio import api
from heimdall.studio.api import app
from heimdall.studio.db import connect
from heimdall.studio.experiments import diff
from heimdall.studio.worker import log_path

client = TestClient(app, base_url='http://127.0.0.1:8400', client=('127.0.0.1', 50000))
"""테스트용 API 클라이언트."""


def _clips(root: Path) -> None:
	"""녹음 하나에 자신감이 다른 클립 2개를 만들어요 (wav 포함).

	Args:
		root: 데이터 폴더.
	"""
	(root / 'clips').mkdir()
	records = []
	for n, confidence in enumerate([0.9, 0.4]):
		clip = f'clips/a-{n:04d}.wav'
		sf.write(root / clip, np.zeros(SAMPLE_RATE, dtype=np.float32), SAMPLE_RATE)
		records.append(
			ClipRecord(
				clip=clip,
				text='초안',
				source='own-rec',
				audio='a',
				start=n,
				end=n + 1,
				status='draft',
				confidence=confidence,
			)
		)
	add_audio(AudioFile(id='a', source='own-rec', origin='x', sha256='a', seconds=2), records)


def test_clip_review_keeps_history(data_root: Path) -> None:
	"""자신감 낮은 클립부터 보여주고, 정답을 고치면 이력이 남아요."""
	_clips(data_root)
	listed = client.get('/api/clips', params={'order': 'confidence', 'status': 'draft'}).json()
	assert listed['total'] == 2
	assert [clip['id'] for clip in listed['clips']] == ['a-0001', 'a-0000']

	audio = client.get('/api/clips/a-0001/audio')
	assert (audio.status_code, audio.headers['content-type']) == (200, 'audio/wav')
	edit = {'text': '고친 정답', 'flags': ['noise'], 'editor': 'me'}
	assert client.put('/api/clips/a-0001/transcript', json=edit).status_code == 200
	clip = client.get('/api/clips/a-0001').json()
	assert (clip['text'], clip['status'], clip['flags']) == ('고친 정답', 'confirmed', ['noise'])
	assert [(e['before'], e['after']) for e in clip['edits']] == [('초안', '고친 정답')]
	assert client.get('/api/clips', params={'flag': 'noise'}).json()['total'] == 1
	assert client.get('/api/clips/counts').json() == {'draft': 1, 'confirmed': 1}
	assert client.get('/api/clips/nope').status_code == 404
	assert client.get('/api/clips/..%2Fsecret/audio').status_code in (404, 422)


def test_speaker_can_be_changed(data_root: Path) -> None:
	"""클립 화자를 바꾸고, 쓰인 화자 목록에 바로 보여요. 이상한 이름 · 없는 클립은 거절해요."""
	_clips(data_root)
	assert client.get('/api/speakers').json() == []
	assert client.put('/api/clips/a-0001/speaker', json={'speaker': 's2'}).status_code == 200
	assert client.get('/api/clips/a-0001').json()['speaker'] == 's2'
	assert client.get('/api/speakers').json() == ['s2']
	assert client.put('/api/clips/a-0001/speaker', json={'speaker': '../x'}).status_code == 422
	assert client.put('/api/clips/nope/speaker', json={'speaker': 's2'}).status_code == 404


@pytest.mark.usefixtures('data_root')
def test_sources_and_import_checks() -> None:
	"""출처를 더할 수 있고, 장부에 없는 출처나 동의 없는 직접 녹음은 줄 세우기 전에 막아요."""
	new = {'id': 'meet-2026', 'kind': 'own', 'license': '본인 녹음', 'upload': False}
	assert client.post('/api/sources', json=new).status_code == 200
	listed = client.get('/api/sources').json()['meet-2026']
	assert (listed['kind'], listed['files'], listed['seconds'], listed['clips']) == ('own', 0, 0, 0)
	missing = client.post('/api/imports', json={'folder': '/x', 'source': 'nowhere'})
	assert missing.status_code == 400
	assert '출처 장부' in missing.json()['error']
	no_consent = client.post('/api/imports', json={'folder': '/x', 'source': 'meet-2026'})
	assert no_consent.status_code == 400
	ok = client.post('/api/imports', json={'folder': '/x', 'source': 'meet-2026', 'consent': True})
	assert client.get(f'/api/jobs/{ok.json()["job"]}').json()['kind'] == 'import'
	assert [job['kind'] for job in client.get('/api/jobs?kind=import&kind=draft').json()] == [
		'import'
	]
	summary = client.get('/api/preprocess').json()
	assert (summary['before']['files'], summary['after']['clips'], summary['flagged']) == (0, 0, [])
	assert summary['settings']['max_clip_seconds'] == 30
	few = client.get('/api/evalsets/preview?test=0.1&dev=0.1')
	assert few.status_code == 400 and '화자' in few.json()['error']
	assert client.get('/api/jobs?kind=draft').json() == []


def test_rulebook_is_checked_and_locked(data_root: Path) -> None:
	"""규칙서는 읽을 수 있는지 확인하고 잠가요. 같은 이름은 다시 만들지 않아요."""
	body = {'id': 'v2', 'text': 'version: v2\nremove_spaces: true\n'}
	assert client.post('/api/rulebooks', json=body).status_code == 200
	assert client.post('/api/rulebooks', json=body).status_code == 409
	broken = client.post('/api/rulebooks', json={'id': 'v3', 'text': 'version: [\n'})
	assert broken.status_code == 400
	assert not (data_root / 'rulebooks' / 'v3.yaml').exists()
	assert [r['id'] for r in client.get('/api/rulebooks').json()] == ['v2']
	assert client.post('/api/rulebooks', json={'id': '../x', 'text': ''}).status_code == 422


def test_upload_stays_in_its_folder(data_root: Path) -> None:
	"""올린 파일은 uploads/<id>/ 안에만 써요. 이름에 경로가 섞여 있어도 밖으로 나가지 않아요."""
	files = [
		('files', ('meeting.wav', b'RIFF1', 'audio/wav')),
		('files', ('../../escape.wav', b'RIFF2', 'audio/wav')),
		('files', ('..', b'RIFF3', 'audio/wav')),
	]
	uploaded = client.post('/api/uploads', files=files).json()
	folder = Path(uploaded['folder'])
	assert folder.parent == data_root / 'uploads'
	assert sorted(p.name for p in folder.iterdir()) == ['audio', 'escape.wav', 'meeting.wav']
	assert not (data_root / 'escape.wav').exists()
	body = {'folder': uploaded['folder'], 'source': 'own-rec', 'consent': True}
	assert client.post('/api/imports', json=body).status_code == 200


@pytest.mark.usefixtures('data_root')
def test_jobs_refuse_unknown_kind_and_test_split() -> None:
	"""없는 작업 종류와, open-test 를 거치지 않은 test 채점은 거절해요."""
	assert client.post('/api/jobs', json={'kind': 'nope'}).status_code == 400
	test = {'model': 'm', 'evalset': 'e', 'rulebook': 'v1', 'split': 'test'}
	assert client.post('/api/jobs', json={'kind': 'evaluate', 'input': test}).status_code == 400
	assert client.post('/api/jobs', json={'kind': 'dataset', 'input': {}}).status_code == 400


def test_open_test_queues_test_evaluation(data_root: Path) -> None:
	"""open-test 는 test split 채점을 줄 세워요."""
	(data_root / 'evalsets' / 'e').mkdir(parents=True)
	(data_root / 'evalsets' / 'e' / 'test.jsonl').touch()
	body = {'model': 'm', 'rulebook': 'v1'}
	job = client.post('/api/evalsets/e/open-test', json=body).json()['job']
	assert client.get(f'/api/jobs/{job}').json()['input']['split'] == 'test'
	assert client.post('/api/evalsets/none/open-test', json=body).status_code == 404


@pytest.mark.usefixtures('data_root')
def test_events_stream_until_job_ends() -> None:
	"""SSE 는 상태를 보내고, 작업이 끝나 있으면 바로 끝나요."""
	job = client.post('/api/jobs', json={'kind': 'draft'}).json()['job']
	with connect() as conn:
		conn.execute(
			"UPDATE job SET status = 'done', result = '{\"clips\": 1}' WHERE id = %s", (job,)
		)
	events = client.get(f'/api/jobs/{job}/events').text
	assert events.startswith('data: ')
	assert '"done"' in events


@pytest.mark.usefixtures('data_root')
def test_metrics_are_progress_lines_from_log() -> None:
	"""학습 그래프용으로 로그에서 진행률 줄만 처음부터 돌려줘요."""
	job = client.post('/api/jobs', json={'kind': 'draft'}).json()['job']
	assert client.get(f'/api/jobs/{job}/metrics').json() == []
	log_path(job).parent.mkdir(parents=True)
	lines = ['$ heimdall train', '{"step": 1, "of": 2, "loss": 0.5}', 'Loading 50%', '{"done": 1}']
	log_path(job).write_text('\n'.join(lines), encoding='utf-8')
	assert client.get(f'/api/jobs/{job}/metrics').json() == [{'step': 1, 'of': 2, 'loss': 0.5}]


@pytest.mark.usefixtures('data_root')
def test_job_clips_are_per_clip_results() -> None:
	"""채점 작업의 클립별 결과를 클립 순서로 돌려줘요. 기록이 없으면 빈 목록이에요."""
	job = client.post('/api/jobs', json={'kind': 'draft'}).json()['job']
	assert client.get(f'/api/jobs/{job}/clips').json() == []
	rows = [
		(job, 'b.wav', '', '네', '네', 0, 1),
		(job, 'a.wav', 'phone', '여보세요', '여보새요', 1, 4),
	]
	with connect() as conn, conn.cursor() as cursor:
		cursor.executemany('INSERT INTO eval_clip VALUES (%s, %s, %s, %s, %s, %s, %s)', rows)
	clips = client.get(f'/api/jobs/{job}/clips').json()
	assert [clip['clip'] for clip in clips] == ['a.wav', 'b.wav']
	keys = ('clip', 'env', 'ref', 'hyp', 'errors', 'chars')
	assert clips[0] == dict(zip(keys, rows[1][1:], strict=True))


def test_experiments_record_changes(data_root: Path) -> None:
	"""실험을 만들면 config · env.lock 을 쓰고, 부모와 바꾼 것을 계산해요."""
	for path in ('datasets/d/manifest.jsonl', 'evalsets/e/dev.jsonl', 'rulebooks/v1.yaml'):
		(data_root / path).parent.mkdir(parents=True, exist_ok=True)
		(data_root / path).touch()
	(data_root / 'datasets/d/info.json').write_text('{"evalset": "e"}', encoding='utf-8')
	base = {'base_model': 'openai/whisper-tiny', 'dataset': 'd', 'evalset': 'e', 'rulebook': 'v1'}
	first = client.post('/api/experiments', json=base).json()
	child = {**base, 'parent': first['id'], 'settings': {'lora': {'r': 8}}}
	second = client.post('/api/experiments', json=child).json()
	assert second['changes'] == [{'key': 'lora.r', 'a': 16, 'b': 8}]
	assert (Path(second['folder']) / 'env.lock').read_text(encoding='utf-8')
	assert client.get(f'/api/experiments/{first["id"]}/diff/{second["id"]}').json()['changes']
	jobs = client.post(f'/api/experiments/{first["id"]}/train').json()['jobs']
	assert len(jobs) == 1
	assert client.get('/api/experiments').json()[1]['runs'][0]['status'] == 'queued'
	missing = client.post('/api/experiments', json={**base, 'dataset': 'none'})
	assert missing.status_code == 404
	(data_root / 'evalsets/other/dev.jsonl').parent.mkdir(parents=True)
	(data_root / 'evalsets/other/dev.jsonl').touch()
	mixed = client.post('/api/experiments', json={**base, 'evalset': 'other'})
	assert mixed.status_code == 400
	assert '평가 화자가 학습에 섞일 수 있어요' in mixed.json()['error']


def test_diff_lists_changed_keys_only() -> None:
	"""설정을 펴서 다른 키만 돌려줘요."""
	a = {'epochs': 3, 'lora': {'r': 16, 'alpha': 32}}
	b = {'epochs': 3, 'lora': {'r': 8, 'alpha': 32}, 'phone': 0.1}
	assert diff(a, b) == [
		{'key': 'lora.r', 'a': 16, 'b': 8},
		{'key': 'phone', 'a': None, 'b': 0.1},
	]


@pytest.mark.usefixtures('data_root')
def test_token_is_required_when_set(monkeypatch: pytest.MonkeyPatch) -> None:
	"""계정 없이 접속 토큰만 정하면 Bearer 토큰 없는 요청은 401 이에요 (옛 쿠키도 안 받아요)."""
	monkeypatch.setenv('HEIMDALL_TOKEN', 'secret')
	assert client.get('/api/sources').status_code == 401
	headers = {'Authorization': 'Bearer secret'}
	assert client.get('/api/sources', headers=headers).status_code == 200
	cookie = TestClient(app, base_url='http://127.0.0.1:8400', cookies={'heimdall_token': 'secret'})
	assert cookie.get('/api/sources').status_code == 401
	assert client.get('/api/auth').json()['has_users'] is False
	assert client.get('/no-api').status_code == 404


@pytest.mark.usefixtures('data_root')
def test_forwarded_outside_requests_need_a_token(monkeypatch: pytest.MonkeyPatch) -> None:
	"""계정 · 토큰이 없으면 프록시가 넘겨준 다른 PC 의 요청은 거절하고, 이 PC 요청은 받아요."""
	monkeypatch.delenv('HEIMDALL_TOKEN', raising=False)
	for local in ('127.0.0.1', '::1', '::ffff:127.0.0.1'):
		assert client.get('/api/sources', headers={'X-Forwarded-For': local}).status_code == 200
	for outside in ('192.168.0.7', '127.0.0.1, 10.0.0.2', 'unknown'):
		response = client.get('/api/sources', headers={'X-Forwarded-For': outside})
		assert response.status_code == 403
		assert '관리자 계정' in response.json()['error']
	monkeypatch.setenv('HEIMDALL_TOKEN', 'secret')
	headers = {'X-Forwarded-For': '192.168.0.7', 'Authorization': 'Bearer secret'}
	assert client.get('/api/sources', headers=headers).status_code == 200


@pytest.mark.usefixtures('data_root')
def test_env_reports_disk_and_versions() -> None:
	"""환경 점검은 GPU 가 없어도 디스크 · 버전을 돌려줘요."""
	env = client.get('/api/env').json()
	assert env['disk_free_gb'] > 0
	assert env['packages']['heimdall-studio'] == '0.1.0'
	assert isinstance(env['wsl'], bool) and env['preset_vram_gb']['balanced'] > 0


def test_apple_silicon_reports_mps_with_unified_memory(monkeypatch: pytest.MonkeyPatch) -> None:
	"""NVIDIA 없는 Apple silicon Mac 이면 통합 메모리로 GPU(mps)를 알려주고 필요량을 2배로 봐요."""
	monkeypatch.setattr(api, '_nvidia', list)
	monkeypatch.setattr(api.platform, 'system', lambda: 'Darwin')
	monkeypatch.setattr(api.platform, 'machine', lambda: 'arm64')
	sysctl = SimpleNamespace(stdout='Apple M1\n')
	monkeypatch.setattr(api.subprocess, 'run', lambda *args, **kwargs: sysctl)
	gib = 1024**3
	memory = SimpleNamespace(total=16 * gib, available=10 * gib)
	monkeypatch.setattr(api.psutil, 'virtual_memory', lambda: memory)
	(gpu,) = api._gpus()
	assert (gpu['name'], gpu['kind'], gpu['vram_gb'], gpu['free_gb']) == (
		'Apple M1 (통합 메모리)',
		'mps',
		16.0,
		10.0,
	)
	assert gpu['presets'] == ['light']  # 4GB × 2 = 8 ≤ 10, 균형 5.5 × 2 = 11 > 10
	monkeypatch.setattr(api.platform, 'machine', lambda: 'x86_64')
	assert api._gpus() == []


def test_gpu_usage_reads_nvidia_smi(monkeypatch: pytest.MonkeyPatch) -> None:
	"""GPU 사용률은 nvidia-smi 값을 숫자로 주고, 못 재는 전력([N/A])은 null 이에요."""
	smi = SimpleNamespace(stdout='NVIDIA GeForce RTX 4060, 40, 2218, 8188, 49, [N/A]\n')
	monkeypatch.setattr(api.subprocess, 'run', lambda *args, **kwargs: smi)
	assert client.get('/api/gpu').json() == [
		{
			'name': 'NVIDIA GeForce RTX 4060',
			'util': 40.0,
			'memory_used_mb': 2218.0,
			'memory_total_mb': 8188.0,
			'temperature_c': 49.0,
			'power_w': None,
		}
	]

	def missing(*args: object, **kwargs: object) -> None:
		raise FileNotFoundError('nvidia-smi')

	monkeypatch.setattr(api.subprocess, 'run', missing)
	assert client.get('/api/gpu').json() == []
