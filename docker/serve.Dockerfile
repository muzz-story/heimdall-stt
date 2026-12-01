# 서빙 CPU 이미지 (heimdall-serve): CT2 모델 폴더만 읽어 /v1 로 받아써요.
# GPU 라이브러리(cuDNN · cuBLAS)와 torch 는 넣지 않아요. 모델은 /models 에 읽기 전용으로 붙여요.
#
#   docker build -f docker/serve.Dockerfile -t heimdall-serve .
#   docker run -p 8500:8500 -e HEIMDALL_SERVE_TOKEN -v <CT2 모델들 폴더>:/models:ro heimdall-serve
#
# 0.0.0.0 에 열어서 HEIMDALL_SERVE_TOKEN 이 없으면 뜨지 않아요 (요청은 Authorization: Bearer).

FROM python:3.12-slim AS build
COPY --from=ghcr.io/astral-sh/uv:0.13.9 /uv /bin/uv
ENV UV_LINK_MODE=copy UV_PROJECT_ENVIRONMENT=/opt/venv UV_PYTHON_DOWNLOADS=never UV_COMPILE_BYTECODE=1
WORKDIR /src
# 이 PC 와 같은 uv.lock 으로 설치해요. 다른 패키지는 잠금 파일을 읽는 데 pyproject 만 필요해요
COPY pyproject.toml uv.lock ./
COPY packages/core/pyproject.toml packages/core/
COPY packages/data/pyproject.toml packages/data/
COPY packages/studio/pyproject.toml packages/studio/
COPY packages/serve packages/serve
RUN uv sync --frozen --no-dev --no-editable --package heimdall-serve

FROM python:3.12-slim
COPY --from=build /opt/venv /opt/venv
ENV PATH=/opt/venv/bin:$PATH
RUN useradd --create-home --uid 1000 serve
USER serve
EXPOSE 8500
ENTRYPOINT ["heimdall-serve", "/models", "--host", "0.0.0.0", "--port", "8500"]
