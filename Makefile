.PHONY: setup lint lint-fix test test-gpu web-lint web-test web-build

# 처음 한 번: 개발 도구 설치 + 커밋 전 훅 등록
setup:
	uv sync --group dev
	uv run pre-commit install

lint:
	uv run ruff check .
	uv run ruff format --check .
	uv run complexipy
	uv run pyright

lint-fix:
	uv run ruff check --fix .
	uv run ruff format .

test:
	uv run pytest

# GPU 가 있는 곳(WSL)에서: whisper-tiny 로 학습 → 채점 → 변환 스모크 테스트
test-gpu:
	uv run pytest -m gpu

# 웹 화면 (web/, Windows 의 Node · pnpm 에서): 검사 · 테스트 · 빌드(web/dist → 스튜디오 API 가 / 로 보여줘요)
web-lint:
	pnpm --dir web lint

web-test:
	pnpm --dir web test

web-build:
	pnpm --dir web build
