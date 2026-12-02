# Heimdall STT

음성 인식(STT) 모델을 **직접 파인튜닝해 보면서 배우는** GUI 툴이에요. 데이터 모으기부터 전사 검수 · 학습 · 채점 · 변환 · 서빙까지, 모델 하나를 만드는 전 과정을 웹 화면에서 단계별로 따라 해요. Whisper 를 바탕으로 해서 약 100개 언어로 학습할 수 있고, 화면 · 설명은 한국어와 영어로 볼 수 있어요 ([언어](#언어)).

[English](#english) · [MIT 라이선스](LICENSE) · [기여하기](CONTRIBUTING.md)

![4단계 전사 · 검수: 클립을 듣고 정답을 고쳐 확정하는 화면](docs/images/ko/4-review.png)

## 왜 만들었나요

Whisper 같은 공개 모델은 바로 쓸 수 있지만, 내 목소리 · 내 분야 용어 · 회의 녹음에 맞게 고치려면 파인튜닝이 필요해요. 그런데 파인튜닝 방법은 노트북 코드 조각과 블로그 글로 흩어져 있어서, 처음 해 보면 "데이터를 어떻게 모으고 나누지?", "점수가 정말 좋아진 걸까?", "만든 모델은 어떻게 쓰지?" 에서 막히기 쉬워요.

Heimdall STT 는 그 과정을 처음부터 끝까지 직접 해 보며 배울 수 있게 만든 작업대예요. 개인용 받아쓰기 앱이 아니라, **STT 모델을 만드는 법을 익히는 도구**예요.

- **단계별로 따라 하기**: 10단계 화면이 순서대로 안내하고, 화면마다 "사용 설명" 과 기술 노트가 무엇을 왜 하는지 풀어 줘요.
- **실수하기 쉬운 곳은 도구가 지켜 주기**: 화자 단위 평가셋 분리, test 를 열 때마다 기록, 신뢰구간, 시드 반복처럼 결과를 믿을 수 있게 하는 방법이 기본으로 들어 있어요.
- **내 손으로 만들어 보기**: 내 PC 의 GPU 로 학습하고, 결과를 변환해 받아쓰기 API 로 바로 써 봐요. 내 PC 로 버거운 실험은 클라우드 학습 패키지로 묶어요.
- **화면 뒤가 보이게**: 화면이 하는 일은 모두 명령줄(CLI)로도 할 수 있어서, 익숙해지면 그대로 코드와 스크립트로 옮겨 가요.

개인 연구로 시작한 프로젝트예요. 학습 데이터 · 학습한 모델 가중치는 이 저장소에 없어요.

## 무엇을 하나요

웹 스튜디오의 10단계를 따라가요.

| 단계 | 하는 일 |
|---|---|
| 1 환경 점검 | GPU · 드라이버 · 저장 공간을 보고, 이 PC 에 맞는 학습 방법(전체 학습 · LoRA)을 골라 줘요 |
| 2 데이터 가져오기 | 내 녹음 · 서버 폴더 · 허깅페이스 공개 데이터셋을 출처 장부와 함께 가져와요 |
| 3 전처리 | 16kHz 모노 변환 · VAD 로 30초 이하 자르기 · 말 없음 클립 · 정답 없는 클립에 AI 초안(large-v3) |
| 4 전사 · 검수 | 자신 없는 클립부터 듣고 고쳐서 확정해요 (단축키 · 고친 이력) |
| 5 평가셋 만들기 | 화자 단위로 dev / test 를 나누고 잠가요. 평가셋 화자는 학습 데이터에서 빠져요 |
| 6 모델 선택 | 베이스 모델(tiny ~ large-v3 · turbo)과 학습 방법을 골라요 |
| 7 학습 | 진행 · ETA · 손실 · dev CER · GPU 사용량 · 작업 로그를 실시간으로 봐요. 버거운 실험은 클라우드 학습 패키지로 묶어요 |
| 8 평가 | 전사 규칙서로 정규화한 뒤 CER 과 95% 신뢰구간, 클립별 결과, 실험 비교 |
| 9 변환 · 배포 | LoRA 합치기 · CTranslate2(int8 · float16) 변환 · 허깅페이스 공개 패키지(모델 카드 · NOTICE) |
| 10 테스트 | 서빙을 띄워 파일 · 마이크로 바로 받아쓰고, 용어 사전 · 화자 분리를 써 봐요 |

그 밖에: 작업 큐 · GPU / CPU 워커, 실험 기록(설정 · 데이터 · 점수 · 만든 사람), 계정 · 역할 · 감사 기록, 선택 기능으로 화면 도우미(Claude · OpenAI · Gemini).

### 화면

| | |
|---|---|
| ![1단계 환경 점검](docs/images/ko/1-env.png) | ![2단계 데이터 가져오기](docs/images/ko/2-import.png) |
| **1 환경 점검** — GPU · VRAM 을 읽고 이 PC 에 맞는 학습 방법을 판정해요 | **2 데이터 가져오기** — 내 녹음 · 서버 폴더 · 공개 데이터셋을 출처와 함께 |
| ![3단계 전처리](docs/images/ko/3-preprocess.png) | ![6단계 모델 선택](docs/images/ko/6-models.png) |
| **3 전처리** — 16kHz 변환 · VAD 로 30초 이하 클립, 전후 요약 | **6 모델 선택** — 베이스 후보 · 이 PC 에서 되는지 · 학습 전 점수 |
| ![설정: 학습 언어](docs/images/ko/settings-language.png) | |
| **설정** — 학습 언어(약 100개) · 도우미 · 외부 서비스 키 | |

화면 언어는 상단바의 **KO | EN** 토글로 바꿔요. 영어 화면 스크린샷은 [English](#english) 쪽에 있어요. 스크린샷의 음성 · 전사는 공개 데이터 [Zeroth Korean](https://huggingface.co/datasets/kresnik/zeroth_korean) (CC BY 4.0) 이에요.

## 구조

```
packages/
  core/     heimdall-core    학습 · 채점 · LoRA 합치기 · CT2 변환 CLI (DB · 웹 없이 파일만 받아요)
  data/     heimdall-data    녹음 → 클립 · AI 초안 · 평가셋 · 데이터셋 (PostgreSQL)
  studio/   heimdall-studio  FastAPI 스튜디오 API · 작업 큐 · 워커
  serve/    heimdall-serve   /v1/transcribe 서빙 (CT2 모델 폴더만 읽고 torch 없이 돌아요)
web/                         React + Vite 웹 화면
docker/                      서빙 CPU 이미지 · 클라우드 학습 GPU 이미지
```

## 필요한 것

- Linux 또는 Windows 의 WSL2(Ubuntu). macOS(Apple silicon)도 돼요 (학습은 mps, 메모리를 더 써요).
- NVIDIA GPU (8GB 이상 권장). 없으면 작은 모델 · 클라우드 학습 패키지로 해요.
- Python 3.12 + [uv](https://docs.astral.sh/uv/), PostgreSQL 16, Node 22 + pnpm 10.

## 빠른 시작

```bash
git clone https://github.com/muzz-story/heimdall-stt.git && cd heimdall-stt
make setup                    # 패키지 · 개발 도구 설치 (uv)
createdb heimdall             # 앱 DB (HEIMDALL_DB, 기본 dbname=heimdall)
createdb heimdall_test        # 테스트 DB (HEIMDALL_TEST_DB)
make test

pnpm --dir web install && pnpm --dir web build   # 웹 화면 빌드 → API 가 / 로 보여줘요
source .venv/bin/activate
heimdall-studio api                              # http://127.0.0.1:8400
heimdall-studio worker --resource gpu            # 다른 터미널: 학습 · 초안 · 채점
heimdall-studio worker --resource cpu            # 다른 터미널: 가져오기 · 변환 · 묶기
```

- 데이터 · 결과는 `~/stt-studio-data` 에 둬요 (`HEIMDALL_DATA_ROOT` 로 바꿔요). WSL 이면 `/mnt/c` 같은 Windows 드라이브보다 WSL 홈이 훨씬 빨라요.
- 테이블은 처음 연결할 때 저절로 만들어져요. 화면 상단의 "사용 설명" 이 단계마다 순서와 주의할 점을 알려줘요.
- 기본으로 `127.0.0.1` 에만 열어요. 다른 기기에서 쓰려면 설정 화면에서 관리자 계정을 만든 뒤 `--host 0.0.0.0` 으로 띄우고, `heimdall-studio cert` · `--tls` 로 https 를 켜요.
- 외부 서비스 키(허깅페이스 토큰 · 도우미 API 키)는 설정 화면에서 넣고, `~/.config/heimdall/.env` (권한 600) 에만 저장돼요.

## 명령줄로 쓰기

화면 없이 같은 일을 CLI 로 할 수 있어요. 경로는 데이터 폴더 기준이에요.

```bash
heimdall-data import ~/recordings --source own-rec --speaker s01 --consent    # 녹음 → 16kHz 클립
heimdall-data import-hf kresnik/zeroth_korean --split train --source zeroth   # 공개 데이터를 정답째
heimdall-data draft                                                           # AI 초안 (GPU)
heimdall-data evalset eval-v1 --general zeroth-test                           # 화자 단위 dev / test (잠금)
heimdall-data dataset data-v1 --evalset eval-v1                               # 평가셋을 뺀 학습 manifest

heimdall train experiments/exp-001/config.yaml --seed 1
heimdall eval experiments/exp-001/runs/seed-1/final --manifest evalsets/eval-v1/dev.jsonl --rulebook rulebooks/v1.yaml
heimdall convert experiments/exp-001/runs/seed-1/final models/v1-ct2-int8
heimdall-serve ~/stt-studio-data/models                                       # http://127.0.0.1:8500/v1/transcribe
```

설정 예시는 [`packages/core/examples`](packages/core/examples), 출처 장부 예시는 [`packages/data/examples/sources.yaml`](packages/data/examples/sources.yaml) 에 있어요.

## 언어

- 화면 언어: 상단바의 **KO | EN** 토글로 바꿔요. 이 브라우저에 기억하고, API 오류 메시지 · 사용 설명 · 기술 노트도 같이 바뀌어요.
- 설정 화면의 **학습 언어**에서 Whisper 가 아는 약 100개 언어 중 하나를 골라요 (기본 한국어 `ko`). AI 초안 · 새 실험 · 공개 데이터 가져오기 · 바로 테스트가 그 언어를 써요.
- 실험은 만들 때의 언어를 `config.yaml` 에 남기고, 채점 · 공개 패키지(모델 카드) · 불러 쓰는 코드는 그 실험의 언어를 따라가요. 언어를 바꿔도 이미 만든 실험은 그대로예요.
- 명령줄에서는 학습 config 의 `language`, `heimdall eval --language`, `heimdall-data draft --language` · `import-hf --language`, 서빙 요청의 `language` 로 정해요.
- 한국어에만 맞춘 부분: 공개 데이터의 AI Hub 전사 표시 정리(한국어일 때만 해요), 정규화 규칙서 예시, 명령줄 · 작업 로그 메시지, 코드 주석. 채점은 글자 단위 오류율(CER)만 내요. 영어처럼 띄어쓰기로 낱말을 나누는 언어는 보통 단어 오류율(WER)로 보는데, 아직 없어요.

## 데이터 원칙

- 평가셋(test split)은 학습 데이터에 섞지 않아요. 화자 단위로 나누고, test 를 채점할 때마다 기록이 남아요.
- 상용 STT API 의 출력은 학습 정답으로 쓰지 않아요. AI 초안은 오픈 모델(Whisper large-v3)로만 만들고 사람이 확정해요.
- 직접 녹음은 녹음된 사람 모두가 동의했을 때만 가져와요 (`--consent`).
- 공개 데이터셋 · 모델은 각자의 이용 약관을 따라요. 이 저장소는 데이터 · 가중치를 배포하지 않아요.

## 라이선스

코드는 [MIT](LICENSE) 예요. 함께 쓰는 것들은 각자의 라이선스를 따라요.

- [Whisper](https://github.com/openai/whisper) 모델: MIT
- [pyannote speaker-diarization-community-1](https://huggingface.co/pyannote/speaker-diarization-community-1) (화자 분리, 선택): CC-BY-4.0, 허깅페이스에서 이용 조건에 동의해야 받아져요
- [amCharts 5](https://www.amcharts.com/) (웹 그래프): 무료 라이선스로 쓰며, 그래프의 amCharts 로고를 지우지 않아야 해요
- psycopg: LGPL-3.0 · PyAV(FFmpeg 포함): BSD / LGPL — 설치할 때 받아 쓰는 라이브러리예요
- 학습 데이터(예: AI Hub · Zeroth)와 그 데이터로 학습한 모델은 각 데이터의 약관을 따라요

---

<a id="english"></a>

# Heimdall STT (English)

A GUI tool for **learning speech recognition (STT) by fine-tuning a model yourself**. From collecting data to transcript review, training, scoring, conversion and serving, you follow the whole process of building one model, step by step, in a web studio. Built on Whisper, it can train in about 100 languages; the UI and help come in Korean and English (see [Languages](#languages)).

![Step 4, transcript review: listen to a clip, fix the text and confirm it](docs/images/en/4-review.png)

## Why this project

Open models such as Whisper work out of the box, but fitting one to your voice, your domain terms or your meeting recordings takes fine-tuning. Fine-tuning know-how, though, is scattered across notebook snippets and blog posts, and first-timers tend to get stuck on questions like "how do I collect and split the data?", "did the score really improve?" and "how do I use the model I made?".

Heimdall STT is a workbench for learning that process by doing it yourself, end to end. It is not a personal dictation app; it is **a tool for learning how STT models are made**.

- **Follow along step by step**: a 10-step UI guides you in order, and each screen has help and tech notes explaining what happens and why.
- **Guard rails where mistakes are easy**: speaker-level eval splits, a log entry every time the test split is opened, confidence intervals and multiple seeds are built in, so you can trust the results.
- **Build it with your own hands**: train on your own GPU, convert the result and use it right away through a transcription API. Experiments too heavy for your machine can be packed for cloud training.
- **See behind the UI**: everything the UI does is also a CLI command, so once you are comfortable you can move to code and scripts.

It started as a personal research project. No training data or trained model weights are included in this repository. Code comments are in Korean.

## What it does

The web studio walks through 10 steps:

1. **Environment check** — GPU, driver and disk; suggests a training method (full or LoRA) that fits this machine.
2. **Import data** — your recordings, a server folder, or Hugging Face datasets, tracked in a source ledger.
3. **Preprocess** — 16 kHz mono, VAD cuts of 30 s or less, silence clips, AI drafts (large-v3) for unlabeled clips.
4. **Transcribe & review** — listen to the least confident clips first, fix and confirm (shortcuts, edit history).
5. **Build eval set** — speaker-level dev / test splits, locked; eval speakers are kept out of training data.
6. **Pick a model** — base model (tiny to large-v3, turbo) and training method.
7. **Train** — live progress, ETA, loss, dev CER, GPU usage and job logs; heavy runs can be packed for cloud training.
8. **Evaluate** — normalization by a transcription rulebook, CER with 95% confidence interval, per-clip results, experiment comparison.
9. **Convert & deploy** — LoRA merge, CTranslate2 (int8, float16) conversion, Hugging Face release package (model card, NOTICE).
10. **Test** — start the server and transcribe files or the microphone, with a term list (hotwords) and optional speaker diarization.

Also: a job queue with GPU / CPU workers, experiment records (config, data, scores, author), accounts with roles and an audit log, and an optional in-app assistant (Claude, OpenAI, Gemini).

### Screenshots

| | |
|---|---|
| ![Step 1, environment check](docs/images/en/1-env.png) | ![Step 2, import data](docs/images/en/2-import.png) |
| **1 Environment** — reads the GPU and VRAM and tells you which training method fits this PC | **2 Import** — your recordings, server folders and public datasets, each with its source |
| ![Step 3, preprocessing](docs/images/en/3-preprocess.png) | ![Step 6, model choice](docs/images/en/6-models.png) |
| **3 Preprocess** — 16 kHz conversion, VAD clips of 30 s or less, before and after summary | **6 Model choice** — base candidates, whether they fit this PC, score before training |
| ![Settings: training language](docs/images/en/settings-language.png) | |
| **Settings** — training language (about 100), assistant, service keys | |

Switch the display language with the **KO | EN** toggle in the top bar; the Korean screenshots are in the Korean section above. The audio and transcripts in the screenshots come from the public [Zeroth Korean](https://huggingface.co/datasets/kresnik/zeroth_korean) dataset (CC BY 4.0).

## Layout

```
packages/
  core/     heimdall-core    training, scoring, LoRA merge, CT2 conversion CLI (files in, no DB or web)
  data/     heimdall-data    recordings to clips, AI drafts, eval sets, datasets (PostgreSQL)
  studio/   heimdall-studio  FastAPI studio API, job queue, workers
  serve/    heimdall-serve   /v1/transcribe server (reads only CT2 model folders, no torch)
web/                         React + Vite web UI
docker/                      CPU serving image, GPU image for cloud training
```

## Requirements

- Linux, or WSL2 (Ubuntu) on Windows. macOS on Apple silicon also works (training on mps, uses more memory).
- An NVIDIA GPU (8 GB or more recommended). Without one, use small models or the cloud training package.
- Python 3.12 with [uv](https://docs.astral.sh/uv/), PostgreSQL 16, Node 22 with pnpm 10.

## Quick start

```bash
git clone https://github.com/muzz-story/heimdall-stt.git && cd heimdall-stt
make setup                    # install packages and dev tools (uv)
createdb heimdall             # app DB (HEIMDALL_DB, default dbname=heimdall)
createdb heimdall_test        # test DB (HEIMDALL_TEST_DB)
make test

pnpm --dir web install && pnpm --dir web build   # build the web UI; the API serves it at /
source .venv/bin/activate
heimdall-studio api                              # http://127.0.0.1:8400
heimdall-studio worker --resource gpu            # another terminal: training, drafts, scoring
heimdall-studio worker --resource cpu            # another terminal: imports, conversion, packing
```

- Data and results live in `~/stt-studio-data` (change with `HEIMDALL_DATA_ROOT`). On WSL, the WSL home is much faster than Windows drives such as `/mnt/c`.
- Tables are created on first connection. The "사용 설명" (help) button in the top bar explains each step.
- By default the API listens only on `127.0.0.1`. To use it from other devices, create an admin account in Settings, start with `--host 0.0.0.0`, and turn on https with `heimdall-studio cert` and `--tls`.
- External service keys (Hugging Face token, assistant API keys) are entered in Settings and stored only in `~/.config/heimdall/.env` (mode 600).

## Command line

Everything the UI does is also available as CLI commands. Paths are relative to the data folder.

```bash
heimdall-data import ~/recordings --source own-rec --speaker s01 --consent    # recordings to 16 kHz clips
heimdall-data import-hf kresnik/zeroth_korean --split train --source zeroth   # public data with labels
heimdall-data draft                                                           # AI drafts (GPU)
heimdall-data evalset eval-v1 --general zeroth-test                           # speaker-level dev / test (locked)
heimdall-data dataset data-v1 --evalset eval-v1                               # training manifest without eval speakers

heimdall train experiments/exp-001/config.yaml --seed 1
heimdall eval experiments/exp-001/runs/seed-1/final --manifest evalsets/eval-v1/dev.jsonl --rulebook rulebooks/v1.yaml
heimdall convert experiments/exp-001/runs/seed-1/final models/v1-ct2-int8
heimdall-serve ~/stt-studio-data/models                                       # http://127.0.0.1:8500/v1/transcribe
```

Config examples are in [`packages/core/examples`](packages/core/examples), and a source ledger example in [`packages/data/examples/sources.yaml`](packages/data/examples/sources.yaml).

<a id="languages"></a>

## Languages

- Display language: switch with the **KO | EN** toggle in the top bar. The browser remembers it, and API error messages, help and tech notes switch too.
- Pick one of the roughly 100 languages Whisper knows under **Training language** in Settings (default Korean, `ko`). AI drafts, new experiments, public dataset imports and quick tests use it.
- Each experiment records its language in `config.yaml`, and scoring, the release package (model card) and the loading code follow that experiment's language. Changing the setting leaves existing experiments as they are.
- On the command line, set it with `language` in the training config, `heimdall eval --language`, `heimdall-data draft --language` / `import-hf --language`, and `language` in serving requests.
- Korean-only parts: cleanup of AI Hub transcription marks in public data (done only for Korean), the normalization rulebook example, command-line and job log messages, and code comments. Scoring reports character error rate (CER) only; languages that separate words with spaces, such as English, are usually scored by word error rate (WER), which is not there yet.

## Data principles

- The eval set (test split) never goes into training data. Splits are by speaker, and every test scoring is logged.
- Commercial STT API output is never used as training labels. AI drafts come only from an open model (Whisper large-v3) and are confirmed by a person.
- Your own recordings are imported only when everyone recorded has consented (`--consent`).
- Public datasets and models follow their own terms. This repository distributes no data or weights.

## License

The code is [MIT](LICENSE). Things it works with keep their own licenses:

- [Whisper](https://github.com/openai/whisper) models: MIT
- [pyannote speaker-diarization-community-1](https://huggingface.co/pyannote/speaker-diarization-community-1) (diarization, optional): CC-BY-4.0, gated on Hugging Face (accept the terms first)
- [amCharts 5](https://www.amcharts.com/) (web charts): used under its free license, which requires keeping the amCharts logo on charts
- psycopg: LGPL-3.0; PyAV (bundles FFmpeg): BSD / LGPL — libraries installed as dependencies
- Training data (for example AI Hub, Zeroth) and models trained on it follow the terms of that data
