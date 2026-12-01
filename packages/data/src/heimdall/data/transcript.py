"""공개 데이터셋 정답의 전사 표시(AI Hub 전사 규칙)를 학습용 글로 정리해요.

AI Hub 계열 데이터(예: 전화 상담 음성)는 정답에 이런 표시가 있어요:

- `n/` 잡음 · `o/` 말 겹침 · `l/` 웃음 · `b/` 숨소리 · `u/` 알아듣기 어려움: 지워요.
- `(6층)/(육 층)` 철자 · 발음 두 번 적기: 앞(철자, 숫자 · 영문)만 남겨요 (직접 녹음 정답도 숫자).
- `((단어))` 불확실한 낱말: 괄호만 지워요.
- `(())` · `((xx))` 들리지 않은 구간, `u/`: 정답이 모자라 확정에서 빼요 (draft, 사람이 다시 들어요).
- `(떠 떠)` 홑괄호: 말 더듬 · 고쳐 말하기라 지워요 (Whisper 는 이런 말을 적지 않아요).
- `어/` 간투어 표시 `/` · 말 더듬 `+` · 불분명 `*`: 기호만 지워요.

그대로 학습하면 모델이 `n/` 같은 표시를 받아쓰는 법을 배워, 긴 녹음의 쉬는 구간에서 `nnnn…` 을
끝없이 써요 (2026-12-01 exp-004 긴 파일 CER 45.7%).
"""

import re
from dataclasses import dataclass
from typing import Final

from heimdall.data.db import connect
from heimdall.data.records import DONE

UNHEARD: Final = re.compile(r'\(\(\s*x*\s*\)\)|(?<![A-Za-z])[uU]/', re.IGNORECASE)
DUAL: Final = re.compile(r'\(([^()]*)\)\s*/?\s*\(([^()]*)\)')
UNSURE: Final = re.compile(r'\(\(([^()]*)\)\)')
STUTTER: Final = re.compile(r'\([^()]*\)')
TAG: Final = re.compile(r'(?<![A-Za-z])[nolbNOLB]/')
FILLER: Final = re.compile(r'(?<=[가-힣])/')
MARK: Final = re.compile(r'[+*]')
SPACES: Final = re.compile(r'\s+')
EDITOR: Final = 'heimdall-data clean-text'
"""고친 이력(clip_edit)에 남기는 이름."""


@dataclass(frozen=True)
class Cleaned:
	"""정리한 정답이에요.

	Attributes:
		text: 표시를 지운 글.
		complete: 들리지 않은 구간 없이 다 적었는지. False 면 확정에서 빼요.
	"""

	text: str
	complete: bool


def clean_transcript(text: str) -> Cleaned:
	"""전사 표시를 지우고 철자 쪽만 남겨요. 순서가 중요해요 (두 번 적기 → 겹괄호 → 홑괄호).

	Args:
		text: 데이터셋의 정답 글.

	Returns:
		정리한 글과 다 적었는지.
	"""
	complete = not UNHEARD.search(text)
	text = UNHEARD.sub(' ', text)
	text = DUAL.sub(r'\1', text)
	text = UNSURE.sub(r'\1', text)
	text = STUTTER.sub(' ', text)
	text = TAG.sub(' ', text)
	text = FILLER.sub('', text)
	text = MARK.sub('', text)
	return Cleaned(SPACES.sub(' ', text).strip(), complete)


def clean_source(source: str) -> dict[str, int]:
	"""이미 가져온 출처의 확정 정답을 정리해요. 바꾼 것은 고친 이력에 전과 후를 남겨요.

	들리지 않은 구간이 있던 클립은 draft 로 돌려 학습 · 평가셋에서 빠지고 검수 화면에 나와요.
	여러 번 돌려도 이미 정리한 클립은 그대로예요.

	Args:
		source: 출처 id.

	Returns:
		본 확정 클립 수 · 고친 수 · draft 로 돌린 수.
	"""
	with connect() as conn, conn.cursor() as cursor:
		rows = cursor.execute(
			'SELECT clip, text, status FROM clip WHERE source = %s AND status = ANY(%s)',
			(source, list(DONE)),
		).fetchall()
		edits = []
		for row in rows:
			cleaned = clean_transcript(row['text'])
			status = row['status'] if cleaned.complete else 'draft'
			if cleaned.text != row['text'] or status != row['status']:
				edits.append((row['clip'], row['text'], cleaned.text, status))
		cursor.executemany(
			'UPDATE clip SET text = %s, status = %s WHERE clip = %s',
			[(after, status, clip) for clip, _, after, status in edits],
		)
		cursor.executemany(
			'INSERT INTO clip_edit (clip, before, after, status, editor)'
			' VALUES (%s, %s, %s, %s, %s)',
			[(*edit, EDITOR) for edit in edits],
		)
	unheard = sum(status == 'draft' for *_, status in edits)
	return {'clips': len(rows), 'changed': len(edits), 'unheard': unheard}
