"""저장소 폴더 규칙 테스트."""

from pathlib import Path

PACKAGES = Path(__file__).resolve().parents[2]
"""저장소의 packages/ 폴더."""


def test_heimdall_namespace_has_no_init() -> None:
	"""src/heimdall 에 __init__.py 가 없어야 패키지들이 heimdall 이름을 나눠 써요."""
	assert list(PACKAGES.glob('*/src/heimdall/__init__.py')) == []
