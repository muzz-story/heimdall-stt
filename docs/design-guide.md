# 디자인 가이드

웹 화면(`web/`)을 만들 때 따르는 규칙이에요. 원본은 화면 설계 캔버스예요: https://claude.ai/artifact/XxT3ADYRf6yJhHJso7Qisd

- 색 · 둥글기 · 글꼴은 아래 **토큰(CSS 변수)만** 써요. 화면 코드에 색 값을 직접 쓰지 않아요.
- 버튼 · 카드 · 배지 · 기술 노트 같은 반복 요소는 공용 컴포넌트(`web/src/shared/ui`)로 만들고 그것만 써요 (5장).
- 토큰은 그대로 `web/src/shared/styles/tokens.css` 로 옮겨요 (맨 아래).

---

## 1. 색

| 토큰 | 값 | 쓰는 곳 |
|------|-----|---------|
| `--color-bg` | `#F4F5F7` | 페이지 배경 |
| `--color-surface` | `#FFFFFF` | 카드 · 메뉴 · 도우미 패널 |
| `--color-surface-muted` | `#F7F8FA` | 파형 배경, 비활성 카드 |
| `--color-border` | `#E1E4EA` | 카드 테두리, 구역 나눔선 |
| `--color-divider` | `#EEF0F3` | 표 행 사이 선 |
| `--color-input-border` | `#C5CAD3` | 입력칸 · 보조 버튼 테두리 |
| `--color-text` | `#16181D` | 본문 |
| `--color-text-secondary` | `#4A4F5C` | 설명 문장 |
| `--color-text-tertiary` | `#5B6170` | 라벨 · 캡션 |
| `--color-header` | `#16181D` | 상단바 배경 |
| `--color-header-text-muted` | `#C9CDD6` | 상단바 보조 글자 |
| `--color-header-chip-bg` | `#2A2E36` | 상단바 GPU 칩 배경 |
| `--color-header-chip-text` | `#E3E6EC` | 상단바 GPU 칩 글자 |
| `--color-surface-hover` | `#EEF1F6` | 메뉴 · 목록 행 hover |
| `--color-primary` | `#2457D6` | 주 버튼, 현재 단계, 선택, 링크 |
| `--color-primary-hover` | `#1A3FA0` | 주 버튼 hover, 링크 hover |
| `--color-primary-soft` | `#E6EDFC` | 현재 단계 배경, 선택된 칩 |
| `--color-primary-faint` | `#F5F8FE` | 실행 계획 카드, 선택된 행 |
| `--color-primary-border` | `#C7D5F6` | 실행 계획 카드 테두리 |

### 상태색

상태는 **배경 + 진한 글자** 짝으로만 써요. 색만으로 의미를 전하지 않고 항상 글자(완료 · 주의 등)를 같이 써요.

| 상태 | 글자 | 배경 | 강조(점 · 막대) | 예시 |
|------|------|------|-----------------|------|
| 성공 · 완료 · 통과 | `#1F6B43` | `#E5F4EC` | `#1F7A4D` | 확정, 바로 가능, 망각 없음 |
| 주의 · 빠듯함 | `#9A3A0A` | `#FCEEE2` | `#C2410C` | 확인 필요, 빠듯함, 데이터 부족 |
| 중립 · 대기 | `#3F4451` | `#ECEEF2` | `#8A909C` | AI 초안, 대기, 클라우드 |
| dev 평가셋 | `#134E48` | `#E6F4F1` | `#0F766E` | dev split 표시 |

- 주의(주황)는 test 잠금 · 중지 버튼 · 낮은 신뢰도 밑줄에도 써요. 중지 버튼 테두리는 `--color-warning-border` (`#E8B48C`) 예요.
- 그래프에서 원본 모델은 `#B8C4DC`, 내 모델은 `--color-primary` 예요. 학습 그래프는 손실 = `--color-primary` 선, dev CER = `--color-warning` 점이에요.

### 기술 노트

| 토큰 | 값 |
|------|-----|
| `--color-note-bg` | `#F5F2FC` |
| `--color-note-border` | `#DCD3F3` |
| `--color-note-tag` | `#5B3FB8` (흰 글자 태그) |
| `--color-note-text` | `#2E2A3A` |

---

## 2. 글꼴

- 본문: **IBM Plex Sans KR** (400 / 500 / 600 / 700)
- 숫자 · 파일명 · 코드 · 모델 이름 · 시간: **IBM Plex Mono** (400 / 500)

| 용도 | 크기 | 굵기 |
|------|------|------|
| 화면 제목 | 26px | 700 |
| 구역 제목 | 17px | 700 |
| 카드 큰 숫자 | 20px | 700 |
| 강조 본문 · 기술 노트 제목 | 15px | 700 |
| 본문 · 버튼 | 14px | 400 / 600 |
| 설명 · 표 보조 | 13px | 400 |
| 라벨 · 배지 | 12px | 600 |
| 단계 번호 | 13px | 600 (`--color-primary`) |

본문 줄 간격 1.55, 기술 노트 1.7.

---

## 3. 간격 · 모양

| 토큰 | 값 | 쓰는 곳 |
|------|-----|---------|
| `--radius-sm` | `6px` | 코드 칩 |
| `--radius-md` | `8px` | 버튼 · 입력칸 · 작은 박스 |
| `--radius-lg` | `12px` | 카드 · 구역 |
| `--radius-pill` | `999px` | 배지 · 필터 칩 |
| `--space-section` | `18px` | 구역 사이 |
| `--space-card` | `20px` | 카드 안쪽 여백 |
| `--touch-min` | `44px` | 클릭 영역 최소 높이 |

그림자 · 그라데이션은 쓰지 않아요. 구분은 테두리와 배경색으로 해요.

---

## 4. 레이아웃

```
┌────────────────────── 상단바 (56px, --color-header) ──────────────────────┐
│ STT Studio · 프로젝트명          GPU 칩 · 가이드 열기                    │
├──────────┬──────────────────────────────────────────┬────────────────────┤
│ 단계 메뉴 │ 작업 영역                                 │ 도우미 패널          │
│ 220~256px│ 패딩 28px 32px, 최소 560px                 │ 300~360px, 끌 수 있음 │
│ 1~10 단계 │ 단계 라벨 → 제목 → 설명 → 카드들 → 기술 노트 │ 대화 + 실행 계획 카드 │
│ 출처 장부 │ → 다음 단계 버튼(오른쪽 아래)              │ + 입력칸             │
│ 실험 기록 │                                          │                    │
│ 설정      │                                          │                    │
└──────────┴──────────────────────────────────────────┴────────────────────┘
```

- 세 칸은 `flex-wrap` 으로 놓고, 좁은 화면에서는 아래로 쌓여요 (800px 이하에서는 메뉴가 한 줄을 다 차지해요). 메뉴는 `sticky` 를 쓰지 않아요.
- 작업 영역은 최대 폭 없이 창 너비를 채워요. 1024px 이상에서는 앱이 창 높이(`100dvh`)에 맞춰지고 페이지 대신 메뉴 · 작업 영역이 따로 스크롤해요. 한 화면에 들어가면 스크롤이 생기지 않아요.
- 검수 화면은 1440px × 720px 이상에서 목록 | 편집 | 규칙서 · 노트 세 칸이 남은 높이를 채우고, 넘치는 칸만 따로 스크롤해요.
- 작업 영역 맨 아래에 출처 줄(footer, `app/layout/AppFooter`)을 둬요: 왼쪽 스튜디오 이름 · 버전, 오른쪽 출처를 밝혀야 하는 오픈소스(Whisper · faster-whisper MIT, pyannote community-1 CC-BY-4.0, amCharts 링크웨어) 링크. 12px · `--color-text-tertiary`, 위에 `--color-divider` 선, 내용이 짧아도 바닥에 붙어요 (`margin-top: auto`). 새로 출처를 밝혀야 하는 라이브러리를 쓰면 여기에 더해요.
- 넓은 표는 `overflow-x: auto` 상자 안에 넣어요.
- 단계 메뉴 항목: 번호 원(24px) + 이름. 완료 = 초록 원 + ✓, 현재 = 파란 원 + `--color-primary-soft` 배경, 대기 = 회색 테두리 원.

---

## 5. 공용 컴포넌트

`web/src/shared/ui/<이름>/` 에 컴포넌트(`<이름>.tsx`)와 모양(`<이름>.css`, BEM 클래스 `이름__부분--상태`)을 같이 둬요. 화면 코드는 `@/shared/ui` (index.ts) 에서만 가져와요. 도메인 상태를 아는 컴포넌트(클립 상태 배지 등)는 도메인 `ui/` 에 두고 공용 `Badge` 를 써요.

| 만든 것 | 쓰는 곳 |
|---------|---------|
| `Button` (primary · secondary · danger, md · sm) | 모든 버튼 |
| `Card` (제목 · 오른쪽 aside) | 구역 |
| `Badge` (상태색 tone) | 상태 · 추천 표시 |
| `ProgressBar` | 검수 진행 · 학습 스텝 · VRAM |
| `TechNote` · `TechNoteGrid` | 기술 노트 |
| `ToggleChip` · `ChipGroup` | 필터 · 재생 속도 · 반복 |
| `Checkbox` · `Field` | 입력 (라벨 + 입력칸 + 도움말) |
| `PageHeader` | 화면 맨 위 (단계 · 제목 · 한 문장 · 오른쪽 요약). 단계가 아닌 화면은 단계 자리에 이름("연구 노트") |
| `DataTable` | 표 (모델 후보 · 실험 기록 · 배포 형식). 숫자 칸은 `data-table__num` (Mono · 오른쪽), 좁으면 표만 옆으로 스크롤 |
| `Alert` (error · info) | 오류 · 알림 한 줄 |
| `Kbd` · `CodeBlock` | 단축키 · 규칙서 원문 |
| `LineChart` (`shared/charts`, amCharts 5) | 선 · 점 그래프. 색 · 글꼴은 토큰에서 읽어요. 무료 라이선스라 amCharts 로고를 지우지 않아요 |

설계상의 모양:

| 컴포넌트 | 모양 |
|----------|------|
| `Button` (주) | 높이 40, `--color-primary` 배경, 흰 글자 600 |
| `Button` (보조) | 높이 40, 흰 배경, `--color-input-border` 테두리 |
| `Button` (위험) | 보조 모양 + 주황 글자 · 주황 테두리 (중지, test 열기) |
| `Card` | 흰 배경, `--color-border` 1px, `--radius-lg`, 패딩 20 |
| `StatusBadge` | pill, 12px 600, 상태색 짝 |
| `ProgressBar` | 높이 8, `--color-border` 바탕, 채움은 primary 또는 성공색 |
| `TechNote` | `<details>` 접기. 보라 태그 "기술 노트" + 질문형 제목 + 2문단 이내 본문. 기본 펼침 |
| `PlanCard` | 도우미의 실행 계획. `--color-primary-faint` 배경, "실행 계획 · 승인 필요" 라벨, 2줄 이내 계획, [승인] [대안] 버튼 |
| `PresetCard` (지금은 학습 도메인 안 `new-experiment__preset`) | 큰 선택 버튼. 이름 + 추천 배지 + 하는 일 + 효과 + VRAM · 예상 시간. 선택 시 primary 테두리 + 3px 연한 링 |
| `DataTable` | 헤더 12px 600 회색, 행 사이 `--color-divider`, 숫자는 Mono · 오른쪽 정렬 |
| `ChatBubble` | 도우미: 회색 배경 왼쪽, 사용자: primary 배경 오른쪽 |
| `CodeBlock` | `#16181D` 배경, Mono 12.5px |

---

## 6. 문구 · 화면 원칙

- 쉬운 해요체로 써요. 전문 용어는 처음 나올 때 기술 노트로 풀어요 ("LoRA 가 뭐야?").
- 각 화면 맨 위: 단계 번호 → 제목 → "무엇을 하는지 + 몰라도 되는 방법" 한 문장.
- 아직 없는 값은 지어내지 않고 `[측정 후 표시]` 처럼 자리만 보여줘요.
- 점수는 항상 기준(dev/test, 시드 수)과 오차 범위를 같이 보여줘요.
- 오래 걸리는 일은 버튼을 누르면 바로 도우미의 실행 계획 카드나 진행 바로 이어져요. 남은 시간은 "예상 완료 오후 3:40 · 약 9분 남음" 처럼 써요.
- 아이콘은 선 아이콘(stroke 1.8~2)만, 이모지는 쓰지 않아요. 아이콘만 있는 버튼에는 `aria-label`.
- 진짜 `<button>` · `<a href>` · `<label>` + `<input>` 을 써요. div 에 클릭을 달지 않아요.
- 글자 대비 4.5:1 이상.

---

## 7. 화면 목록

| 화면 | 핵심 요소 |
|------|-----------|
| 1 환경 점검 | GPU · CUDA · WSL2 · 저장 공간 카드, "이 PC 에 맞는 학습 방법" 표, 준비 체크리스트 |
| 2 데이터 가져오기 | 4가지 경로 카드(녹음 · AI Hub · 공개 · TTS), 출처 장부 표 |
| 3 전처리 | 5단계 진행 카드, 전후 비교, 걸러낸 것, 옵션 |
| 4 전사 · 검수 | 클립 목록(필터), 파형 + 재생, AI 초안(낮은 신뢰도 밑줄), 최종 전사 입력, 플래그, 단축키, 전사 규칙서 표 |
| 5 평가셋 | 학습 / dev / test 막대, 지키는 규칙, 시험 범위, 따로 재는 체크셋, 잠금 |
| 6 모델 선택 | Scout, 탭(학습 베이스 · CT2 실행 모델 · 도메인 LoRA 전문가) |
| 7 학습 | 프리셋 카드, 데이터 증강, 실험 설정(시드 · 바꾼 것 · 학습률), 학습 모니터(진행 · 예상 완료 · 손실/CER 그래프 · VRAM 게이지 · 체크포인트) |
| 7-1 클라우드 패키지 | 5단계 흐름, 포함 옵션, 파일 목록, 코드 미리보기 탭, GPU 안내, 결과 가져오기 |
| 8 평가 | 한 줄 판정, "믿어도 돼요?" 4카드, 항목별 CER ± 범위, 배포 형식 재채점, 문장별 비교, 2단계 실험 |
| 9~10 배포 · 테스트 | 실행 형식 선택, 화자 분리 스위치, 용어 사전, API 서버, 바로 테스트(파일 · 마이크), 공개 패키지 |
| 실험 기록 | 실험 표(바꾼 것 · 데이터 · 평가셋 · 시드 · CER · 판정), 두 실험 비교, 다시 만들기 |

---

## tokens.css

```css
:root {
	--color-bg: #F4F5F7;
	--color-surface: #FFFFFF;
	--color-surface-muted: #F7F8FA;
	--color-border: #E1E4EA;
	--color-divider: #EEF0F3;
	--color-input-border: #C5CAD3;
	--color-text: #16181D;
	--color-text-secondary: #4A4F5C;
	--color-text-tertiary: #5B6170;
	--color-header: #16181D;
	--color-header-text-muted: #C9CDD6;
	--color-header-chip-bg: #2A2E36;
	--color-header-chip-text: #E3E6EC;
	--color-surface-hover: #EEF1F6;

	--color-primary: #2457D6;
	--color-primary-hover: #1A3FA0;
	--color-primary-soft: #E6EDFC;
	--color-primary-faint: #F5F8FE;
	--color-primary-border: #C7D5F6;

	--color-success-text: #1F6B43;
	--color-success-bg: #E5F4EC;
	--color-success: #1F7A4D;
	--color-warning-text: #9A3A0A;
	--color-warning-bg: #FCEEE2;
	--color-warning: #C2410C;
	--color-warning-border: #E8B48C;
	--color-neutral-text: #3F4451;
	--color-neutral-bg: #ECEEF2;
	--color-neutral: #8A909C;
	--color-dev-text: #134E48;
	--color-dev-bg: #E6F4F1;
	--color-dev: #0F766E;
	--color-chart-baseline: #B8C4DC;

	--color-note-bg: #F5F2FC;
	--color-note-border: #DCD3F3;
	--color-note-tag: #5B3FB8;
	--color-note-text: #2E2A3A;

	--font-sans: 'IBM Plex Sans KR', system-ui, sans-serif;
	--font-mono: 'IBM Plex Mono', ui-monospace, monospace;

	--radius-sm: 6px;
	--radius-md: 8px;
	--radius-lg: 12px;
	--radius-pill: 999px;
	--space-section: 18px;
	--space-card: 20px;
	--touch-min: 44px;
}
```
