"""heimdall 명령: train · bench · eval · merge · convert.

결과는 표준 출력 마지막 줄에 JSON 하나로 내보내요. 실패하면 {"error": ...} 를 내고 1 로 끝나요.
"""

import argparse
import json
import traceback
from pathlib import Path

from heimdall.core import __version__

# 무거운 라이브러리(torch 등)는 명령을 고른 뒤에 불러서 --help 가 바로 뜨게 해요


def _train(args: argparse.Namespace) -> object:
	"""학습하고 final 폴더 경로를 돌려줘요. 결과는 <config 폴더>/runs/seed-N/ 에 생겨요.

	Args:
		args: 명령줄 인자.

	Returns:
		표준 출력에 JSON 으로 낼 값.
	"""
	from heimdall.core.config import load_config
	from heimdall.core.train import train

	run_dir = args.config.parent / 'runs' / f'seed-{args.seed}'
	return {'done': str(train(load_config(args.config), run_dir, args.seed, args.resume))}


def _bench(args: argparse.Namespace) -> object:
	"""20스텝만 돌려 예상 시간 · VRAM 을 돌려줘요.

	Args:
		args: 명령줄 인자.

	Returns:
		표준 출력에 JSON 으로 낼 값.
	"""
	from heimdall.core.config import load_config
	from heimdall.core.train import bench

	return {'bench': bench(load_config(args.config), args.seed)}


def _eval(args: argparse.Namespace) -> object:
	"""채점하고 결과를 돌려줘요. --out 을 주면 파일로도 저장해요.

	Args:
		args: 명령줄 인자.

	Returns:
		표준 출력에 JSON 으로 낼 값.
	"""
	from heimdall.core.evaluate import evaluate_model

	report = evaluate_model(args.model, args.manifest, args.rulebook, args.language)
	if args.out:
		args.out.write_text(report.model_dump_json(indent=2), encoding='utf-8')
	return report.model_dump()


def _merge(args: argparse.Namespace) -> object:
	"""LoRA 어댑터를 합치고 저장 폴더를 돌려줘요.

	Args:
		args: 명령줄 인자.

	Returns:
		표준 출력에 JSON 으로 낼 값.
	"""
	from heimdall.core.merge import merge_lora

	return {'done': str(merge_lora(args.adapter, args.out))}


def _convert(args: argparse.Namespace) -> object:
	"""CT2 로 변환하고 저장 폴더를 돌려줘요.

	Args:
		args: 명령줄 인자.

	Returns:
		표준 출력에 JSON 으로 낼 값.
	"""
	from heimdall.core.convert import convert_ct2

	return {'done': str(convert_ct2(args.model, args.out, args.quantization))}


def _parser() -> argparse.ArgumentParser:
	"""명령과 인자를 정의해요. 명령마다 handler 에 실행할 함수를 달아요."""
	parser = argparse.ArgumentParser(prog='heimdall', description='한국어 STT 학습 코어')
	parser.add_argument('--version', action='version', version=f'heimdall {__version__}')
	commands = parser.add_subparsers(required=True)

	for name, handler, help_text in [
		('train', _train, '학습 (결과: <config 폴더>/runs/seed-N/)'),
		('bench', _bench, '20스텝만 돌려 예상 시간 · VRAM 재기'),
	]:
		command = commands.add_parser(name, help=help_text)
		command.add_argument('config', type=Path)
		command.add_argument('--seed', type=int, default=1)
		command.set_defaults(handler=handler)
	commands.choices['train'].add_argument(
		'--resume', action='store_true', help='마지막 체크포인트에서 이어서 학습'
	)

	evaluate = commands.add_parser('eval', help='CER 채점 (경로는 데이터 폴더 기준)')
	evaluate.add_argument('model', type=Path)
	evaluate.add_argument('--manifest', required=True)
	evaluate.add_argument('--rulebook', required=True)
	evaluate.add_argument('--language', default='ko')
	evaluate.add_argument('--out', type=Path)
	evaluate.set_defaults(handler=_eval)

	merge = commands.add_parser('merge', help='LoRA 어댑터를 베이스 모델에 합치기')
	merge.add_argument('adapter', type=Path)
	merge.add_argument('out', type=Path)
	merge.set_defaults(handler=_merge)

	convert = commands.add_parser('convert', help='CTranslate2 변환 (LoRA 면 먼저 합쳐요)')
	convert.add_argument('model', type=Path)
	convert.add_argument('out', type=Path)
	convert.add_argument('--quantization', default='int8')
	convert.set_defaults(handler=_convert)
	return parser


def main() -> None:
	"""명령줄 진입점. 고른 명령을 실행하고 결과를 JSON 한 줄로 내보내요.

	Raises:
		SystemExit: 명령이 실패했을 때 (종료 코드 1).
	"""
	args = _parser().parse_args()
	try:
		result = args.handler(args)
	except Exception as e:  # CLI 진입점이라 모든 실패를 한 줄 JSON 으로 알려요
		traceback.print_exc()
		print(json.dumps({'error': f'{type(e).__name__}: {e}'}, ensure_ascii=False), flush=True)
		raise SystemExit(1) from e
	print(json.dumps(result, ensure_ascii=False), flush=True)
