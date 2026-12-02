"""메시지 언어 테스트: 화면이 heimdall_lang=en 쿠키를 보내면 API 가 영어로 답해요."""

from fastapi.testclient import TestClient

from heimdall.studio.api import app


def test_api_answers_in_the_cookie_language() -> None:
	"""쿠키가 없으면 한국어, en 이면 영어 오류 메시지예요. 초기화 확인 말도 두 언어 모두 받아요."""
	client = TestClient(app, base_url='http://127.0.0.1:8400', client=('127.0.0.1', 50000))
	assert client.get('/api/jobs/999999').json() == {'error': '작업 999999 이 없어요'}
	client.cookies.set('heimdall_lang', 'en')
	assert client.get('/api/jobs/999999').json() == {'error': 'No job 999999'}
	wrong = client.post('/api/reset', json={'confirm': 'nope'})
	assert wrong.json() == {'error': 'Type "reset" in the confirm box'}
	assert client.post('/api/reset', json={'confirm': 'reset'}).status_code == 200
