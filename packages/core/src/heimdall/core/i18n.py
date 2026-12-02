"""메시지 언어(ko · en)예요.

스튜디오 API 가 요청마다 화면 언어(`heimdall_lang` 쿠키)로 정하고, 명령줄은 기본인 한국어예요.
문구는 쓰는 자리에 `t('한국어', 'English')` 로 두 언어를 나란히 적어요.
"""

from contextvars import ContextVar
from typing import Final

LANG: Final[ContextVar[str]] = ContextVar('heimdall_lang', default='ko')
"""지금 요청(또는 프로세스)의 언어예요. 'en' 이 아니면 모두 한국어로 봐요."""


def t(ko: str, en: str) -> str:
	"""지금 언어에 맞는 문구를 골라요.

	Args:
		ko: 한국어 문구.
		en: 영어 문구.

	Returns:
		지금 언어가 en 이면 영어, 아니면 한국어 문구.
	"""
	return en if LANG.get() == 'en' else ko
