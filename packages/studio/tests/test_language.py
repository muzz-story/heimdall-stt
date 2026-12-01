"""스튜디오 언어 테스트: 설정 · 초안 · 가져오기 · 채점 · 모델 목록이 언어를 따라가요."""

from fastapi.testclient import TestClient

from heimdall.studio.api import app
from heimdall.studio.db import connect
from heimdall.studio.jobs import KINDS
from heimdall.studio.settings import studio_language


def _local() -> TestClient:
	"""계정 없는 모드의 이 PC 브라우저예요 (관리자 일을 해도 돼요)."""
	return TestClient(app, base_url='http://127.0.0.1:8400', client=('127.0.0.1', 50000))


def _argv(kind: str, data: dict) -> list[str]:
	"""작업 하나의 실행 명령이에요."""
	return KINDS[kind].argv({'input': data})


def _language_of(argv: list[str]) -> str:
	"""명령의 --language 값이에요."""
	return argv[argv.index('--language') + 1]


def test_language_setting_defaults_to_korean_and_checks_the_code() -> None:
	"""처음은 ko 이고, Whisper 가 아는 언어 코드만 저장해요."""
	client = _local()
	first = client.get('/api/settings/language').json()
	assert first['language'] == 'ko'
	assert {'code': 'en', 'name': 'english'} in first['choices']
	assert client.put('/api/settings/language', json={'language': 'xx'}).status_code == 400
	assert client.put('/api/settings/language', json={'language': 'en'}).json()['language'] == 'en'
	assert studio_language() == 'en'


def test_jobs_use_the_studio_language_and_scoring_uses_the_experiment_language() -> None:
	"""초안 · 가져오기는 스튜디오 언어, 채점은 학습한 실험의 언어예요 (합치기 · 변환도 따라가요)."""
	assert _language_of(_argv('draft', {})) == 'ko'
	_local().put('/api/settings/language', json={'language': 'en'})
	hub = {'repo': 'a/b', 'split': 'test', 'source': 'pub-set'}
	assert _language_of(_argv('draft', {})) == _language_of(_argv('import_hf', hub)) == 'en'
	with connect() as conn:
		conn.execute(
			'INSERT INTO experiment (config, dataset, evalset, rulebook, seeds)'
			""" VALUES ('{"language": "ja"}', 'd', 'e', 'v1', '[1]')"""
		)
		conn.execute('INSERT INTO run (experiment, seed) VALUES (1, 1)')
		conn.execute(
			'INSERT INTO model_version (run, parent, kind, path) VALUES'
			" (1, NULL, 'lora', '/m/1'), (NULL, 1, 'merged', '/m/2'),"
			" (NULL, 2, 'ct2-int8', '/m/3'), (NULL, NULL, 'base', 'openai/whisper-tiny')"
		)
	score = {'model': '/m/3', 'evalset': 'eval-v1', 'rulebook': 'v1'}
	assert _language_of(_argv('evaluate', {**score, 'model_version': 3})) == 'ja'
	assert _language_of(_argv('evaluate', {**score, 'model_version': 4})) == 'en'
	assert _language_of(_argv('evaluate', score)) == 'en'
	models = _local().get('/api/models').json()
	assert [(model['id'], model['language']) for model in models] == [
		(4, None),
		(3, 'ja'),
		(2, 'ja'),
		(1, 'ja'),
	]
