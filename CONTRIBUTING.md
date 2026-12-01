# 기여하기

이슈 · PR 모두 고마워요. [English](#english)

## 어떻게 반영돼요

이 저장소는 따로 개발하는 저장소에서 검증한 버전을 릴리스마다 커밋 하나로 올려요. 그래서 PR 은 여기서 바로 merge 하지 않고, 검토한 뒤 개발 저장소에 옮겨 다음 릴리스에 함께 나와요. PR 에는 그 사실과 반영된 버전을 댓글로 남길게요.

## 규칙

- 코드 스타일은 [`docs/code-style.md`](docs/code-style.md), 웹 화면은 [`docs/design-guide.md`](docs/design-guide.md) 를 따라요.
- 모듈 · 클래스 · 함수에는 Google 스타일 docstring 을 한국어 해요체로 써요. `#` 주석은 왜(WHY)에만 짧게 써요.
- 복잡도 상한: 순환복잡도 10 이하, 인지복잡도 15 이하. 넘으면 함수를 나눠요.
- 패키지 경계: 학습 코어(`packages/core`)는 DB · 웹을 모르고, 서빙(`packages/serve`)은 코어 · 데이터 · 스튜디오를 부르지 않아요. 웹은 `/api` 만 불러요.
- 토큰 · API 키를 코드 · 설정 · 로그에 넣지 않아요. 평가셋(test)을 학습에 섞지 않고, 상용 STT API 출력을 학습 정답으로 쓰지 않아요.

## 검사

```bash
make setup      # 처음 한 번: 개발 도구 + 커밋 전 훅
make lint       # ruff · complexipy · pyright (GitHub 검사와 같아요)
make test       # pytest (PostgreSQL 테스트 DB: HEIMDALL_TEST_DB, 기본 dbname=heimdall_test)
make test-gpu   # NVIDIA GPU 에서 whisper-tiny 로 학습 → 채점 → 변환 스모크 테스트
pnpm --dir web lint && pnpm --dir web test
```

---

<a id="english"></a>

# Contributing

Issues and pull requests are welcome.

## How changes land

This repository receives one commit per release, taken from a separate development repository after it is tested there. So pull requests are not merged here directly: after review they are moved into the development repository and ship with the next release. Each PR gets a comment saying so, and which version includes it.

## Rules

- Follow [`docs/code-style.md`](docs/code-style.md) for code and [`docs/design-guide.md`](docs/design-guide.md) for the web UI (both in Korean).
- Modules, classes and functions get Google-style docstrings written in Korean. Keep `#` comments short and only for the why.
- Complexity limits: cyclomatic 10 or less, cognitive 15 or less. Split functions that go over.
- Package boundaries: the training core (`packages/core`) knows nothing about the DB or web, and serving (`packages/serve`) never calls core, data or studio. The web UI only calls `/api`.
- Never put tokens or API keys in code, config or logs. Never mix the eval set (test) into training, and never use commercial STT API output as training labels.

## Checks

```bash
make setup      # once: dev tools and pre-commit hook
make lint       # ruff, complexipy, pyright (same as GitHub checks)
make test       # pytest (PostgreSQL test DB: HEIMDALL_TEST_DB, default dbname=heimdall_test)
make test-gpu   # smoke test on an NVIDIA GPU: train, score and convert with whisper-tiny
pnpm --dir web lint && pnpm --dir web test
```
