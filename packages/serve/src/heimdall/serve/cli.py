"""heimdall-serve 명령: CT2 모델 폴더로 /v1 받아쓰기 API 를 띄워요.

    heimdall-serve ~/stt-studio-data/models              # 안의 CT2 폴더를 다 올려요
    heimdall-serve ~/stt-studio-data/models/job-8-ct2-int8 --port 8500

--diarize 를 주면 pyannote 화자 분리도 올려요 (선택 설치 · HF_TOKEN 필요).
기본으로 127.0.0.1 에만 열어요. 바깥에 열려면 HEIMDALL_SERVE_TOKEN 을 넣어야 해요.
"""

import argparse
import os
from functools import partial
from pathlib import Path

from heimdall.serve import __version__

LOOPBACK = frozenset({'127.0.0.1', 'localhost', '::1'})
"""이 PC 에서만 접속되는 주소."""


def _parser() -> argparse.ArgumentParser:
	"""인자를 정의해요."""
	parser = argparse.ArgumentParser(prog='heimdall-serve', description='Heimdall 서빙 API (/v1)')
	parser.add_argument('--version', action='version', version=f'heimdall-serve {__version__}')
	parser.add_argument('models', type=Path, help='CT2 폴더, 또는 CT2 폴더들이 든 폴더')
	parser.add_argument('--model', help='model 을 안 주는 요청에 쓸 모델 (기본: 이름 순 첫 모델)')
	parser.add_argument('--device', choices=['cpu', 'cuda'], default='cpu')
	parser.add_argument('--diarize', action='store_true', help='화자 분리도 올리기 (pyannote)')
	parser.add_argument('--host', default='127.0.0.1')
	parser.add_argument('--port', type=int, default=8500)
	return parser


def main() -> None:
	"""명령줄 진입점.

	Raises:
		SystemExit: 바깥에 여는데 접속 토큰이 없거나, 모델을 찾지 못했을 때.
	"""
	import uvicorn

	from heimdall.serve.app import TOKEN_ENV, create_app, find_models, load_ct2
	from heimdall.serve.diarize import load_pyannote

	args = _parser().parse_args()
	# 녹음을 받는 API 라, 바깥에 열 때는 토큰 없이 아무나 쓰지 못하게 해요
	if args.host not in LOOPBACK and not os.environ.get(TOKEN_ENV):
		raise SystemExit(f'{args.host} 로 열려면 {TOKEN_ENV} 환경변수에 접속 토큰을 넣어 주세요')
	try:
		paths = find_models(args.models)
		# 토큰 · 설치 문제를 첫 요청이 아니라 띄울 때 알려주려고 미리 올려요
		diarizer = load_pyannote(args.device) if args.diarize else None
		app = create_app(paths, partial(load_ct2, device=args.device), args.model, diarizer)
	except (ValueError, OSError, RuntimeError) as error:
		raise SystemExit(str(error)) from error
	uvicorn.run(app, host=args.host, port=args.port)
