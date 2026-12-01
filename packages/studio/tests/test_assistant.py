"""도우미 테스트: 공급자 고르기 · 대화(지금 상태 · 계획 검사) · 세 공급자 답 읽기 (가짜 SDK)."""

import json
from pathlib import Path
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

from heimdall.data.records import Source, save_source
from heimdall.studio import assistant
from heimdall.studio.api import app
from heimdall.studio.assistant import TOOL, Answer, ChatTurn, Choice
from heimdall.studio.db import connect

client = TestClient(app, base_url='http://127.0.0.1:8400', client=('127.0.0.1', 50000))
"""테스트용 API 클라이언트."""

EVALUATE = {'model': 'openai/whisper-small', 'evalset': 'e', 'rulebook': 'v1'}
"""형식이 맞는 dev 채점 입력."""


def _keys(monkeypatch: pytest.MonkeyPatch, **keys: str) -> None:
	"""사용자 키 파일 대신 주어진 키만 있게 해요."""
	monkeypatch.setattr(assistant, 'key_env', lambda: keys)


@pytest.mark.usefixtures('data_root')
def test_choice_defaults_to_a_provider_with_a_key_and_is_saved(
	monkeypatch: pytest.MonkeyPatch,
) -> None:
	"""고른 적이 없으면 키가 있는 공급자의 기본 모델이고, 고르면 저장돼요."""
	_keys(monkeypatch, GEMINI_API_KEY='g')
	state = client.get('/api/assistant').json()
	assert (state['provider'], state['model'], state['ready']) == (
		'gemini',
		'gemini-pro-latest',
		True,
	)
	assert [p['id'] for p in state['providers']] == ['anthropic', 'openai', 'gemini']
	saved = client.put(
		'/api/assistant', json={'provider': 'anthropic', 'model': 'claude-sonnet-5-5'}
	)
	assert (saved.json()['model'], saved.json()['ready']) == ('claude-sonnet-5-5', False)
	assert client.put('/api/assistant', json={'provider': 'x', 'model': 'm'}).status_code == 422
	assert (
		client.put('/api/assistant', json={'provider': 'openai', 'model': 'a b'}).status_code == 422
	)


def test_chat_sends_state_without_paths_or_transcripts_and_checks_plans(
	data_root: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
	"""지금 상태에는 전사 글자 · 데이터 폴더 경로가 없고, 형식이 틀린 계획 · test 채점은 빠져요."""
	save_source('own', Source.model_validate({'kind': 'own', 'license': '본인'}))
	with connect() as conn:
		conn.execute(
			'INSERT INTO audio_file (id, source, origin, sha256, seconds)'
			" VALUES ('a', 'own', 'x', 's', 1)"
		)
		conn.execute(
			'INSERT INTO clip (clip, audio, text, source, start, "end")'
			" VALUES ('clips/a.wav', 'a', '비밀 전사', 'own', 0, 1)"
		)
		conn.execute(
			"INSERT INTO model_version (kind, path) VALUES ('full', %s)",
			(str(data_root / 'models/m'),),
		)
	seen: dict = {}

	def fake(choice: Choice, key: str | None, system: str, turns: list[ChatTurn]) -> Answer:
		seen.update(model=choice.model, key=key, system=system, turns=turns)
		calls = [
			{'kind': 'evaluate', 'input': EVALUATE, 'summary': 'small 을 dev 로 재요'},
			{'kind': 'evaluate', 'input': {**EVALUATE, 'split': 'test'}, 'summary': 'test'},
			{'kind': 'import', 'input': {}, 'summary': '가져오기'},
			{'kind': 'train', 'input': {'experiment': 'x'}, 'summary': '틀린 입력'},
		]
		return Answer('재 볼게요.', calls)

	_keys(monkeypatch, ANTHROPIC_API_KEY='k')
	monkeypatch.setitem(assistant.ASK, 'anthropic', fake)
	history = [
		{'role': 'user', 'text': '안녕'},
		{'role': 'assistant', 'text': '네'},
		{'role': 'user', 'text': 'small 재 줘'},
	]
	reply = client.post(
		'/api/assistant/chat', json={'messages': history, 'screen': 'models'}
	).json()
	assert reply['text'] == '재 볼게요.'
	assert [plan['input']['split'] for plan in reply['plans']] == ['dev']
	assert len(reply['dropped']) == 3
	last = seen['turns'][-1].text
	assert last.startswith('[지금 상태]') and last.endswith('small 재 줘')
	assert '"screen": "models"' in last and '"/models/m"' in last
	assert '비밀 전사' not in last and str(data_root) not in last
	assert seen['key'] == 'k' and 'propose_job' in seen['system']
	assert '"evaluate"' in seen['system']  # 작업 입력 형식이 같이 가요

	assert client.post('/api/assistant/chat', json={'messages': history[:2]}).status_code == 400
	_keys(monkeypatch)
	assert client.post('/api/assistant/chat', json={'messages': history}).status_code == 404


def _block(**fields: object) -> SimpleNamespace:
	return SimpleNamespace(**fields)


def test_each_provider_answer_becomes_text_and_calls(monkeypatch: pytest.MonkeyPatch) -> None:
	"""세 공급자의 답 모양을 같은 Answer 로 읽어요 (SDK 는 가짜예요)."""
	sent: dict = {}
	call = {'kind': 'evaluate', 'input': EVALUATE, 'summary': 's'}

	def claude(**request: object) -> SimpleNamespace:
		sent['claude'] = request
		blocks = [
			_block(type='thinking', thinking=''),
			_block(type='text', text='좋아요'),
			_block(type='tool_use', name=TOOL, input=call),
		]
		return SimpleNamespace(stop_reason='tool_use', content=blocks)

	fake_beta = SimpleNamespace(messages=SimpleNamespace(create=claude))
	keys: list = []

	def anthropic_client(**kwargs: object) -> SimpleNamespace:
		keys.append(kwargs.get('api_key'))
		return SimpleNamespace(beta=fake_beta)

	monkeypatch.setattr(assistant.anthropic, 'Anthropic', anthropic_client)
	turns = [ChatTurn(role='user', text='q')]
	opus = Choice(provider='anthropic', model='claude-opus-5-5')
	answer = assistant.ASK['anthropic'](opus, 'k', 'sys', turns)
	assert (answer.text, answer.calls) == ('좋아요', [call])
	assert sent['claude']['fallbacks'] == 'default'
	haiku = Choice(provider='anthropic', model='claude-haiku-5-5', auth='oauth')
	assistant.ASK['anthropic'](haiku, None, 's', turns)
	assert sent['claude']['fallbacks'] is assistant.anthropic.omit
	assert keys == ['k', None]  # OAuth 면 키 없이 만들어 SDK 가 ant 로그인을 찾아요

	output = [
		_block(type='message'),
		_block(type='function_call', name=TOOL, arguments=json.dumps(call)),
	]
	reply = SimpleNamespace(output=output, output_text='네')

	def responses_create(**request: object) -> object:
		sent['openai'] = request
		if not request.get('stream'):
			return reply
		done = SimpleNamespace(type='response.completed', response=reply)
		return iter([SimpleNamespace(type='response.created'), done])

	responses = SimpleNamespace(create=responses_create)
	monkeypatch.setattr(
		assistant.openai, 'OpenAI', lambda **kwargs: SimpleNamespace(responses=responses)
	)
	gpt = Choice(provider='openai', model='gpt')
	assert assistant.ASK['openai'](gpt, 'k', 's', turns) == Answer('네', [call])
	assert 'stream' not in sent['openai']
	plan = Choice(provider='openai', model='gpt', auth='oauth')
	assert assistant.ASK['openai'](plan, 'token', 's', turns) == Answer('네', [call])
	assert (sent['openai']['store'], sent['openai']['stream']) == (False, True)

	parts = [
		_block(text='생각', thought=True, function_call=None),
		_block(text='네', thought=None, function_call=None),
		_block(text=None, thought=None, function_call=_block(name=TOOL, args=call)),
	]
	candidate = SimpleNamespace(content=SimpleNamespace(parts=parts))

	def gemini(model: str, contents: list, config: object) -> SimpleNamespace:
		sent['gemini'] = (contents, config)
		return SimpleNamespace(candidates=[candidate])

	models = SimpleNamespace(generate_content=gemini)
	clients: list = []

	def gemini_client(**kwargs: object) -> SimpleNamespace:
		clients.append(kwargs)
		return SimpleNamespace(models=models)

	monkeypatch.setattr(assistant.genai, 'Client', gemini_client)
	history = [ChatTurn(role='user', text='q'), ChatTurn(role='assistant', text='a'), *turns]
	gem = Choice(provider='gemini', model='g')
	assert assistant.ASK['gemini'](gem, 'k', 's', history) == Answer('네', [call])
	assert [content.role for content in sent['gemini'][0]] == ['user', 'model', 'user']
	vertex = Choice(provider='gemini', model='g', auth='oauth', project='my-proj')
	assistant.ASK['gemini'](vertex, None, 's', turns)
	assert clients == [
		{'api_key': 'k'},
		{'vertexai': True, 'project': 'my-proj', 'location': 'global'},
	]


@pytest.mark.usefixtures('data_root')
def test_oauth_choice_needs_a_sign_in(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
	"""OAuth 로 고르면 키 대신 로그인 상태를 봐요. 로그인이 없으면 대화가 이유와 함께 멈춰요."""
	_keys(monkeypatch)
	monkeypatch.setattr(assistant.oauth, 'TOKENS_FILE', tmp_path / 'openai-oauth.json')
	monkeypatch.setattr(assistant.shutil, 'which', lambda name: None)
	saved = client.put(
		'/api/assistant', json={'provider': 'openai', 'model': 'gpt-6.2-sol', 'auth': 'oauth'}
	).json()
	assert saved['ready'] is False
	states = {p['id']: p['oauth'] for p in saved['providers']}
	assert states['openai']['detail'].startswith('ChatGPT 로 로그인')
	assert states['anthropic']['detail'].startswith('ant 명령이 없어요')
	history = {'messages': [{'role': 'user', 'text': '안녕'}]}
	refused = client.post('/api/assistant/chat', json=history)
	assert refused.status_code == 502 and 'ChatGPT' in refused.json()['error']
	client.put('/api/assistant', json={'provider': 'gemini', 'model': 'g', 'auth': 'oauth'})
	assert client.post('/api/assistant/chat', json=history).status_code == 404  # 프로젝트 없음
	bad = {'provider': 'gemini', 'model': 'g', 'auth': 'oauth', 'project': 'Bad Project'}
	assert client.put('/api/assistant', json=bad).status_code == 422
