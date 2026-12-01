# 학습 코어 GPU 이미지 (heimdall-core): 클라우드 학습 패키지(7-1)의 run.sh 를 설치 없이 돌려요.
# torch 휠에 CUDA 런타임이 들어 있어서 호스트에는 NVIDIA 드라이버와 컨테이너 툴킷만 있으면 돼요.
#
#   docker build -f docker/gpu-worker.Dockerfile -t heimdall-gpu-worker .
#   unzip cloud-exp-NNN-job-M.zip -d pack && cd pack
#   docker run --gpus all -v "$PWD":/work heimdall-gpu-worker            # = bash run.sh
#
# run.sh 는 heimdall 명령이 있으면 pip 설치를 건너뛰어요. 이미지는 이 PC 와 같은 uv.lock 으로 만들어서
# 같은 커밋에서 만든 실험의 env.lock 과 버전이 같아요. 내려받은 모델은 /work/.hf-cache 에 남겨서
# 끊긴 뒤 다시 돌려도 다시 받지 않아요. 게이트 모델만 -e HF_TOKEN 을 넘겨요.
# 컨테이너는 root 로 돌아서 /work 에 쓴 파일(runs · result.tgz · .hf-cache)이 root 소유예요. 클라우드에서는
# 상관없고, 일반 사용자로 지울 때는 같은 이미지로 지워요 (docker run --rm -v "$PWD":/work --entrypoint sh ...).

FROM python:3.12-slim AS build
COPY --from=ghcr.io/astral-sh/uv:0.13.9 /uv /bin/uv
ENV UV_LINK_MODE=copy UV_PROJECT_ENVIRONMENT=/opt/venv UV_PYTHON_DOWNLOADS=never UV_COMPILE_BYTECODE=1
WORKDIR /src
COPY pyproject.toml uv.lock ./
COPY packages/data/pyproject.toml packages/data/
COPY packages/studio/pyproject.toml packages/studio/
COPY packages/serve/pyproject.toml packages/serve/
COPY packages/core packages/core
RUN uv sync --frozen --no-dev --no-editable --package heimdall-core

FROM python:3.12-slim
COPY --from=build /opt/venv /opt/venv
ENV PATH=/opt/venv/bin:$PATH HF_HOME=/work/.hf-cache
WORKDIR /work
CMD ["bash", "run.sh"]
