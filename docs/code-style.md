# 코드 스타일 규칙

모든 파일 작업에 적용해요. 사람이든 AI 든 같은 규칙을 따라요. 기계로 확인할 수 있는 부분은 도구가 검사해요.

| 영역 | 검사 도구 | 설정 위치 |
|------|-----------|-----------|
| Python (학습 코어 · API) | ruff (린트 + 포맷), complexipy (인지복잡도), pyright (타입) | `pyproject.toml` |
| TypeScript (웹, M4 부터) | ESLint | `web/eslint.config.mjs` |
| 공통 (들여쓰기 · 줄 끝) | EditorConfig | `.editorconfig` |

```bash
make lint       # 검사 (GitHub 자동 검사 · 커밋 전 훅과 같은 검사)
make lint-fix   # 자동으로 고칠 수 있는 것(모양 · 임포트 순서 등) 고치기
```

---

## 복잡도 상한 (병합 전 필수)

| 지표 | 상한 | 검사 |
|------|------|------|
| 순환복잡도 (CC) | **≤ 10** | ruff `C901` |
| 인지복잡도 | **≤ 15** | complexipy |

넘으면 바로 함수를 나눠요. 학습 루프처럼 단계가 많은 코드는 단계마다 작은 함수로, 계산은 부작용 없는 순수 함수로 빼요.

**예외 없음:** 처음부터 모든 코드가 규칙을 지켜요.
- 위반을 예외 목록에 넣지 않아요 (`per-file-ignores` 로 숨기기 금지).
- 꼭 필요한 한 줄 예외만 이유 주석과 함께 `# noqa: <코드>` 로 둬요.

---

## Kent Beck 4 Rules of Simple Design

1. 모든 테스트를 통과한다
2. 의도를 명확하게 드러낸다 (이름이 목적을 설명)
3. 중복을 제거한다 (3번 반복된 뒤 추상화)
4. 요소를 최소화한다 (필요 없는 함수 · 클래스 · 파일 금지)

---

## 네이밍

### Python

| 대상 | 스타일 | 예시 |
|------|--------|------|
| 변수, 함수, 파라미터, 모듈 | snake_case | `eval_set`, `load_manifest()`, `normalize.py` |
| 클래스, 타입 별칭 | PascalCase | `TrainConfig`, `ClipRow` |
| 모듈 레벨 상수 | UPPER_SNAKE_CASE | `SAMPLE_RATE`, `MAX_CLIP_SECONDS` |
| 내부용 | 앞에 `_` | `_bootstrap_ci()` |

### TypeScript (웹)

| 대상 | 스타일 | 예시 |
|------|--------|------|
| 변수, 함수, 파라미터 | camelCase | `jobId`, `loadExperiment()` |
| 타입, 인터페이스, 컴포넌트 | PascalCase | `Experiment`, `ClipEditor` |
| 모듈 레벨 상수 | UPPER_SNAKE_CASE | `POLL_INTERVAL_MS` |
| 파일명 (컴포넌트 제외) | kebab-case | `job-api.ts`, `cer-format.ts` |
| 컴포넌트 파일명 | PascalCase | `ClipEditor.tsx` |

- 인터페이스에 `I` 접두사 금지 (`IUser` → `User`)
- Hugging Face 설정 키 · HTTP 헤더 · DB 컬럼처럼 바깥에서 정한 이름은 그대로 써요

---

## 타입

### Python

- 모든 함수에 인자 · 반환 타입을 적어요 (ruff `ANN`)
- `Any` 금지 (ruff `ANN401`) — `object` 를 쓰고 `isinstance` 로 좁혀요
- 바깥 라이브러리 때문에 꼭 필요하면 이유 주석과 함께 `# noqa: ANN401`
- 설정 · 데이터 행은 `dataclass` 나 pydantic 모델로 이름 붙여요. `dict[str, object]` 로 넘기지 않아요

```python
# ✅
def char_error_rate(refs: list[str], hyps: list[str]) -> float:
	...

# ❌
def char_error_rate(refs, hyps):
	...
```

### TypeScript

- `any` 금지 — `unknown` 을 쓰고 좁혀요
- Non-null assertion(`!`) 금지 — 명시적으로 확인해요
- 내보내는(export) 함수에는 반환 타입을 적어요

---

## 변수 선언

- Python: 다시 넣지 않는 값은 한 번만 넣어요. 모듈 상수는 `Final` 로 표시해요
- TypeScript: `const` 기본, 다시 넣을 때만 `let`, `var` 금지
- 구조 분해(언패킹)를 써요

```python
# ✅
start, end = clip.span

# ❌
start = clip.span[0]
end = clip.span[1]
```

---

## 임포트

순서: 표준 라이브러리 → 외부 패키지 → 이 프로젝트 모듈 (ruff `I` 가 자동 정렬)

```python
from pathlib import Path

import torch
from transformers import WhisperForConditionalGeneration

from heimdall.core.config import TrainConfig
```

- `from x import *` 금지 (ruff `F403`)
- TypeScript `import * as` 금지 — 필요한 이름만 가져와요

---

## 에러 처리

- 빈 `except: pass` 금지 (ruff `S110`, `E722`, `BLE001`) — 로그를 남기거나, 다시 던지거나, **이유 주석**을 달아요
- 잡을 예외를 좁혀요. `except Exception` 은 최상위(CLI 진입점)에서만 써요
- 문자열은 작은따옴표(`'`), 값을 넣을 때는 f-string

```python
# ✅
try:
	model = load_checkpoint(path)
except FileNotFoundError as e:
	raise CheckpointMissing(path) from e

# ✅ 일부러 무시할 때는 이유 주석
except OSError:
	# 캐시 폴더가 없어도 학습은 계속할 수 있어요
	pass  # noqa: S110

# ❌
try:
	...
except:
	pass
```

---

## 모양 (자동으로 고쳐져요)

- **들여쓰기**: 탭, 너비 4 (`.editorconfig`, ruff format `indent-style = "tab"`)
- **줄 길이**: 100
- **따옴표**: 작은따옴표 (ruff format `quote-style = "single"`)
- **TypeScript 중괄호**: 여는 중괄호는 항상 다음 줄 (Allman). 한 줄짜리 `{ … }` 는 괜찮아요
- **TypeScript 세미콜론**: 항상

---

## 폴더 · 파일 구성 (Python 패키지 안)

- 패키지 안은 **기능(파이프라인 단계)마다 모듈 한 파일**로 평평하게 둬요: `data.py`, `train.py`, `evaluate.py` … Python 은 "깊은 것보다 평평한 것이 낫다"가 기본이에요
- 한 모듈이 커지거나(약 400줄 이상) 역할이 둘로 갈리면 **같은 이름의 하위 패키지**로 바꿔요: `train.py` → `train/__init__.py` + `train/callbacks.py`. import 경로(`heimdall.core.train`)는 그대로라 바깥 코드는 안 바뀌어요
- `utils.py` · `helpers.py` · `common.py` 같은 잡동사니 모듈은 만들지 않아요. 함수는 쓰는 곳과 가까운 모듈에 둬요
- 테스트는 모듈과 1:1 로 `tests/test_<모듈>.py` 에 둬요

### 시작점 (C 의 `main.c` 에 해당)

Python 은 파일 이름이 아니라 `pyproject.toml` 에 적은 함수가 시작점이에요. 패키지마다 아래 파일을 같은 역할로 둬요.

| 파일 | 역할 |
|------|------|
| `pyproject.toml` 의 `[project.scripts]` | 명령 이름 → 시작 함수 (`heimdall = "heimdall.core.cli:main"`) |
| `cli.py` | 명령줄 인자를 읽고 각 모듈 함수를 부르는 `main()`. 흐름의 맨 위예요 |
| `__main__.py` | `python -m heimdall.<패키지>` 로 실행할 때 `cli.main()` 을 불러요 (명령이 PATH 에 없을 때용) |
| `__init__.py` | 패키지 표시 · 패키지 설명 · `__version__`. 실행 코드는 두지 않아요 |

- 나머지 모듈(`train.py` 등)은 라이브러리예요. `if __name__ == '__main__':` 같은 실행 코드를 두지 않아요
- 웹 서버(studio · serve)는 `cli.py` 대신 `app.py` 의 FastAPI `app` 이 시작점이 돼요. M3 에서 정해요

---

## 문서 주석 (docstring)

모듈 · 클래스 · 함수에는 **Google 스타일 docstring** 을 한국어 해요체로 써요. 무엇을 하는지, 인자 · 반환 · 예외가 뭔지 알려 줘요 (ruff `D`, `convention = "google"` 이 검사해요). 편집기에서 마우스를 올리면 이 설명이 떠요.

| 대상 | 쓰는 것 |
|------|---------|
| 모듈 (파일 맨 위) | 한 줄 요약 + 필요하면 이 파일이 맡는 일 |
| 클래스 | 한 줄 요약 + `Attributes:` (필드마다 설명) |
| 함수 · 메서드 | 한 줄 요약 + `Args:` · `Returns:` · `Raises:` (있는 것만) |
| 모듈 상수 | 바로 아래 줄에 문자열 한 줄 (`"""…"""`) |
| 테스트 함수 | 무엇을 보장하는지 한 줄 |

```python
"""전사 규칙서로 텍스트를 정규화해요."""

MAX_CLIP_SECONDS: Final = 30
"""Whisper 가 한 번에 받는 최대 길이(초)."""


class Rule(BaseModel):
	"""정규식 치환 규칙 하나.

	Attributes:
		pattern: 찾을 정규식.
		repl: 바꿀 문자열. 비우면 지워요.
	"""


def normalize(text: str, rulebook: Rulebook) -> str:
	"""채점 전에 정답과 인식 결과를 같은 모양으로 맞춰요.

	Args:
		text: 정규화할 문장.
		rulebook: 적용할 규칙서.

	Returns:
		정규화한 문장.

	Raises:
		re.error: 규칙의 정규식이 잘못됐을 때.
	"""
```

- 첫 줄은 요약 한 문장, 마침표로 끝내요
- 타입은 함수 시그니처에 있으니 docstring 에 다시 쓰지 않아요
- 바깥 라이브러리가 정한 콜백 인자(`args`, `state` 같은)도 한 줄씩 적어요

---

## 코드 주석 (`#`)

코드 사이 주석은 **왜(WHY)** 에만 써요. 무엇을 · 어떻게는 코드와 docstring 이 말해요. 쉬운 한국어 해요체로 짧게 써요.

```python
# ✅ 코드만 봐서는 모르는 이유
# 4060(8GB)에서 배치를 키우면 OOM 이 나서, 누적으로 실질 배치를 맞춰요
grad_accum = target_batch // device_batch

# ❌ 코드를 그대로 읽은 주석
# 체크포인트를 저장해요
save_checkpoint(model, path)
```

---

## 학습 코어 규칙 (packages/core)

- 학습 코어는 DB · 웹 · 화면을 모르고, **파일(config + manifest)만** 입력으로 받아요
- 진행 상황은 표준 출력에 JSON 한 줄씩 내보내요 (`{"step":50,"of":72,"eta_s":540,"vram_gb":5.4}`). 사람용 로그는 표준 에러로 보내요
- 랜덤 시드 · 라이브러리 버전 · GPU 이름을 run 마다 `env.json` 으로 남겨요
- 경로는 `pathlib.Path` 로 다뤄요 (ruff `PTH`)
- 평가셋 test split 은 학습 코드에서 읽지 않아요
