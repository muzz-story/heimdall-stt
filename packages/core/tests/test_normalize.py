"""규칙서 정규화 테스트."""

from heimdall.core.normalize import Rule, Rulebook, normalize


def test_strips_punctuation_and_spaces() -> None:
	"""문장부호와 공백을 지우고 영문은 소문자로 바꿔요."""
	assert (
		normalize('안녕하세요, 반갑습니다!  OK.', Rulebook(version='t')) == '안녕하세요반갑습니다ok'
	)


def test_keeps_single_spaces_when_asked() -> None:
	"""remove_spaces 를 끄면 공백을 하나로만 줄여요."""
	rulebook = Rulebook(version='t', remove_spaces=False)
	assert normalize(' 회의를  시작할게요. ', rulebook) == '회의를 시작할게요'


def test_applies_rules_before_punctuation() -> None:
	"""치환 규칙이 문장부호 제거보다 먼저 적용돼요."""
	rulebook = Rulebook(version='t', replace=[Rule(pattern=r'\(웃음\)')])
	assert normalize('네 (웃음) 좋아요', rulebook) == '네좋아요'


def test_nfkc_folds_fullwidth() -> None:
	"""전각 문자는 보통 문자로 바꿔요."""
	assert normalize('ＡＢＣ１２３', Rulebook(version='t')) == 'abc123'
