"""전사 규칙서로 텍스트를 정규화해요.

정답과 인식 결과를 같은 규칙으로 맞춘 뒤 CER 을 재야 점수가 공정해요.
검수 화면과 채점이 같은 규칙서를 써요.
"""

import re
import unicodedata
from pathlib import Path

import yaml
from pydantic import BaseModel


class Rule(BaseModel):
	"""정규식 치환 규칙 하나.

	Attributes:
		pattern: 찾을 정규식.
		repl: 바꿀 문자열. 비우면 지워요.
	"""

	pattern: str
	repl: str = ''


class Rulebook(BaseModel):
	"""전사 규칙서 한 버전의 채점용 정규화 규칙.

	Attributes:
		version: 규칙서 버전 (예: v1).
		replace: 순서대로 적용할 치환 규칙.
		remove_spaces: 공백을 모두 지울지. 끄면 여러 공백을 하나로만 줄여요.
	"""

	version: str
	replace: list[Rule] = []
	# 한국어는 띄어쓰기 흔들림이 커서 CER 은 공백을 빼고 재요
	remove_spaces: bool = True


def load_rulebook(path: Path) -> Rulebook:
	"""규칙서 YAML 을 읽어요.

	Args:
		path: 규칙서 파일 경로 (예: rulebooks/v1.yaml).

	Returns:
		읽은 규칙서.

	Raises:
		pydantic.ValidationError: version 이 없거나 규칙 모양이 잘못됐을 때.
	"""
	return Rulebook.model_validate(yaml.safe_load(path.read_text(encoding='utf-8')))


def normalize(text: str, rulebook: Rulebook) -> str:
	"""채점 전에 문장을 규칙서대로 맞춰요.

	순서: 유니코드 NFKC → 소문자 → 치환 규칙 → 문장부호 제거 → 공백 정리.
	치환 규칙이 문장부호보다 먼저라서 `(웃음)` 같은 표시를 규칙으로 지울 수 있어요.

	Args:
		text: 정규화할 문장.
		rulebook: 적용할 규칙서.

	Returns:
		정규화한 문장.

	Raises:
		re.error: 규칙의 정규식이 잘못됐을 때.
	"""
	text = unicodedata.normalize('NFKC', text).lower()
	for rule in rulebook.replace:
		text = re.sub(rule.pattern, rule.repl, text)
	text = ''.join(ch for ch in text if not unicodedata.category(ch).startswith('P'))
	if rulebook.remove_spaces:
		return re.sub(r'\s+', '', text)
	return re.sub(r'\s+', ' ', text).strip()
