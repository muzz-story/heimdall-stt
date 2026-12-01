"""heimdall-data 명령: load-files · import · import-hf · clean-text · draft · evalset · dataset.

결과는 표준 출력 마지막 줄에 JSON 하나로 내보내요. 실패하면 {"error": ...} 를 내고 1 로 끝나요.
경로 값은 모두 데이터 폴더(HEIMDALL_DATA_ROOT) 기준이에요. import 할 녹음 폴더만 어디든 돼요.
기록(출처 장부 · 녹음 · 클립)은 DB(HEIMDALL_DB)에 있어요.
"""

import argparse
import json
import traceback
from pathlib import Path

from heimdall.data import __version__

# 무거운 라이브러리(torch 등)는 명령을 고른 뒤에 불러서 --help 가 바로 뜨게 해요


def _import(args: argparse.Namespace) -> object:
	"""녹음 폴더를 가져와 클립으로 잘라요.

	Args:
		args: 명령줄 인자.

	Returns:
		표준 출력에 JSON 으로 낼 값.
	"""
	from heimdall.data.ingest import Labels, import_folder

	labels = Labels(args.source, args.speaker, args.env, args.consent)
	return import_folder(args.folder, labels)


def _import_hf(args: argparse.Namespace) -> object:
	"""허깅페이스 데이터셋을 정답째 가져와요.

	Args:
		args: 명령줄 인자.

	Returns:
		표준 출력에 JSON 으로 낼 값.
	"""
	from heimdall.data.hub import import_hub
	from heimdall.data.ingest import Labels

	labels = Labels(args.source, env=args.env)
	columns = (args.text_column, args.speaker_column)
	return import_hub(
		args.repo, args.split, labels, *columns, max_files=args.max_files, language=args.language
	)


def _clean_text(args: argparse.Namespace) -> object:
	"""이미 가져온 출처의 확정 정답에서 전사 표시를 정리해요.

	Args:
		args: 명령줄 인자.

	Returns:
		표준 출력에 JSON 으로 낼 값 (출처마다 본 · 고친 · draft 로 돌린 수).
	"""
	from heimdall.data.transcript import clean_source

	return {source: clean_source(source) for source in args.sources}


def _draft(args: argparse.Namespace) -> object:
	"""정답 없는 클립에 AI 초안을 달아요.

	Args:
		args: 명령줄 인자.

	Returns:
		표준 출력에 JSON 으로 낼 값.
	"""
	from heimdall.data.draft import DRAFT_MODEL, draft_all

	return draft_all(args.model or DRAFT_MODEL, args.language, args.batch_size)


def _evalset(args: argparse.Namespace) -> object:
	"""확정 클립으로 평가셋을 만들어요.

	Args:
		args: 명령줄 인자.

	Returns:
		표준 출력에 JSON 으로 낼 값.
	"""
	from heimdall.data.splits import build_evalset

	general = tuple(args.general)
	return build_evalset(args.name, args.test, args.dev, args.seed, general, args.longform_minutes)


def _load_files(_args: argparse.Namespace) -> object:
	"""데이터 폴더의 파일 기록(sources.yaml 등)을 DB 로 옮겨요.

	Args:
		_args: 명령줄 인자 (쓰지 않아요).

	Returns:
		표준 출력에 JSON 으로 낼 값.
	"""
	from heimdall.data.records import load_files

	return load_files()


def _dataset(args: argparse.Namespace) -> object:
	"""확정 클립으로 학습 데이터셋을 만들어요.

	Args:
		args: 명령줄 인자.

	Returns:
		표준 출력에 JSON 으로 낼 값.
	"""
	from heimdall.data.splits import build_dataset

	return build_dataset(args.name, args.evalset)


def _parser() -> argparse.ArgumentParser:
	"""명령과 인자를 정의해요. 명령마다 handler 에 실행할 함수를 달아요."""
	parser = argparse.ArgumentParser(prog='heimdall-data', description='한국어 STT 데이터 준비')
	parser.add_argument('--version', action='version', version=f'heimdall-data {__version__}')
	commands = parser.add_subparsers(required=True)

	files = commands.add_parser(
		'load-files', help='sources.yaml · M2 파일 기록을 DB 로 옮기기 (여러 번 해도 돼요)'
	)
	files.set_defaults(handler=_load_files)

	ingest = commands.add_parser('import', help='녹음 폴더 가져오기 → 16kHz 클립으로 자르기')
	ingest.add_argument('folder', type=Path)
	ingest.add_argument('--source', required=True, help='출처 장부의 출처 id')
	ingest.add_argument('--speaker', default='', help='화자 id (비면 녹음마다 따로)')
	ingest.add_argument('--env', default='', help='녹음 환경 (예: meeting, phone)')
	ingest.add_argument(
		'--consent',
		action='store_true',
		help='녹음된 사람 모두 연구용 사용에 동의함 (직접 녹음은 필수)',
	)
	ingest.set_defaults(handler=_import)

	hub = commands.add_parser(
		'import-hf', help='허깅페이스 공개 데이터셋을 정답째 가져오기 (확정 상태로 들어가요)'
	)
	hub.add_argument('repo', help='데이터셋 이름 (예: kresnik/zeroth_korean)')
	hub.add_argument('--split', required=True, help='train · test 등')
	hub.add_argument('--source', required=True, help='출처 장부의 출처 id')
	hub.add_argument('--env', default='', help='녹음 환경 (예: read)')
	hub.add_argument('--language', default='ko', help='데이터 언어 (ko 면 AI Hub 전사 표시 정리)')
	hub.add_argument(
		'--text-column',
		default='',
		help='정답 열 (비우면 text · sentence · transcription … 순서로 찾기)',
	)
	hub.add_argument(
		'--speaker-column',
		default='',
		help='화자 열 (비우면 speaker_id · client_id 를 찾고, 없으면 파일마다 하나)',
	)
	hub.add_argument(
		'--max-files',
		type=int,
		default=0,
		help='앞에서 이만큼의 parquet 파일만 (0 이면 전부). 늘려서 다시 하면 이어서 가져와요',
	)
	hub.set_defaults(handler=_import_hf)

	clean = commands.add_parser(
		'clean-text',
		help='가져온 확정 정답의 전사 표시(n/ · o/ · (철자)/(발음) …) 정리 (못 들은 구간은 draft)',
	)
	clean.add_argument('sources', nargs='+', help='출처 id (예: pub-test)')
	clean.set_defaults(handler=_clean_text)

	draft = commands.add_parser('draft', help='정답 없는 클립에 AI 초안 달기 (GPU)')
	draft.add_argument('--model', help='초안 모델 (기본: openai/whisper-large-v3)')
	draft.add_argument('--language', default='ko')
	draft.add_argument('--batch-size', type=int, default=8)
	draft.set_defaults(handler=_draft)

	evalset = commands.add_parser(
		'evalset', help='확정 클립 → 화자 단위 dev · test + 체크셋 (잠금)'
	)
	evalset.add_argument('name', help='평가셋 이름 (예: eval-v1)')
	evalset.add_argument('--test', type=float, default=0.1, help='test 길이 비율')
	evalset.add_argument('--dev', type=float, default=0.1, help='dev 길이 비율')
	evalset.add_argument('--seed', type=int, default=0)
	evalset.add_argument(
		'--general', action='append', default=[], help='일반 성능 체크셋 출처 id (여러 번 가능)'
	)
	evalset.add_argument(
		'--longform-minutes', type=float, default=30, help='긴 파일 체크셋 최소 길이(분)'
	)
	evalset.set_defaults(handler=_evalset)

	dataset = commands.add_parser('dataset', help='평가셋 화자를 뺀 확정 클립 → manifest (잠금)')
	dataset.add_argument('name', help='데이터셋 이름 (예: data-v1)')
	dataset.add_argument('--evalset', required=True, help='뺄 평가셋 이름')
	dataset.set_defaults(handler=_dataset)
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
