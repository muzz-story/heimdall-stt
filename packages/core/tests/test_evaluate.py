"""CER · 신뢰구간 · 채점 테스트."""

import pytest

from heimdall.core.data import ClipRow
from heimdall.core.evaluate import cer_with_ci, clip_results, score
from heimdall.core.normalize import Rulebook


def test_perfect_match_is_zero() -> None:
	"""모두 맞히면 CER 과 신뢰구간이 모두 0 이에요."""
	result = cer_with_ci(['안녕하세요', '반가워요'], ['안녕하세요', '반가워요'])
	assert (result.cer, result.low, result.high) == (0.0, 0.0, 0.0)


def test_cer_pools_errors_over_all_characters() -> None:
	"""CER 은 문장별 평균이 아니라 전체 글자 수 기준이에요."""
	# 1글자 틀림 / 전체 10글자
	result = cer_with_ci(['안녕하세요', '반갑습니다'], ['안녕하새요', '반갑습니다'])
	assert result.cer == pytest.approx(0.1)
	assert result.low <= result.cer <= result.high
	assert result.clips == 2


def test_empty_reference_counts_hallucinated_characters() -> None:
	"""말 없음 클립에서 지어낸 글자는 모두 오류로 세요."""
	result = cer_with_ci(['', '네'], ['감사합니다', '네'])
	assert result.cer == pytest.approx(5.0)


def test_score_normalizes_and_splits_by_env() -> None:
	"""규칙서로 정규화한 뒤 전체와 환경별 CER 을 내요."""
	rows = [
		ClipRow(clip='a.wav', text='네, 맞아요.', env='meeting'),
		ClipRow(clip='b.wav', text='여보세요', env='phone'),
	]
	overall, by_env = score(rows, ['네 맞아요', '여보새요'], Rulebook(version='t'))
	assert overall.cer == pytest.approx(1 / 8)
	assert by_env['meeting'].cer == 0.0
	assert by_env['phone'].cer == pytest.approx(0.25)


def test_clip_results_keep_normalized_text_and_errors() -> None:
	"""클립마다 정규화한 정답 · 인식 결과와 오류 글자 수를 남겨요."""
	rows = [ClipRow(clip='a.wav', text='여보세요.', env='phone'), ClipRow(clip='b.wav', text='')]
	results = clip_results(rows, ['여보새요', '감사'], Rulebook(version='t'))
	assert [(r.clip, r.env, r.ref, r.hyp) for r in results] == [
		('a.wav', 'phone', '여보세요', '여보새요'),
		('b.wav', '', '', '감사'),
	]
	assert [(r.errors, r.chars) for r in results] == [(1, 4), (2, 0)]
