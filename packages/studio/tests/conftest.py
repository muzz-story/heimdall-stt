"""스튜디오 테스트 공용: /api 요청마다 로그인 계정을 DB 에서 확인해서, 테스트마다 빈 DB 를 써요."""

import pytest

from heimdall.studio import auth


@pytest.fixture(autouse=True)
def empty_studio(db: str, monkeypatch: pytest.MonkeyPatch) -> str:
	"""빈 DB 스키마(계정 없음)와 빈 로그인 실패 기록으로 시작해요.

	Returns:
		이 테스트가 쓰는 DB 연결 주소.
	"""
	monkeypatch.setattr(auth, '_failures', {})
	return db
