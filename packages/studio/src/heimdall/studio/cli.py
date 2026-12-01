"""heimdall-studio 명령: api · cert · user · worker · pack · unpack · publish.

- api: 스튜디오 API 서버. 기본으로 127.0.0.1 에만 열어요. --tls 면 https 예요.
- cert: https 용 자체 서명 인증서 만들기.
- worker: 작업 워커. GPU 워커 하나, CPU 워커는 여러 개 띄워도 돼요.
- pack · unpack: 클라우드 학습 패키지 묶기 · result.tgz 풀기. 워커가 작업으로 불러요. 결과는
  표준 출력 마지막 줄에 JSON 하나로 내고, 실패하면 {"error": ...} 를 내고 1 로 끝나요.

기록은 DB(HEIMDALL_DB), 파일은 데이터 폴더(HEIMDALL_DATA_ROOT)에 있어요.
"""

import argparse
import json
import os
import sys
import traceback
from collections.abc import Callable
from pathlib import Path

from heimdall.studio import __version__

LOOPBACK = frozenset({'127.0.0.1', 'localhost', '::1'})
"""이 PC 에서만 접속되는 주소."""


def _api(args: argparse.Namespace) -> None:
	"""API 서버를 띄워요.

	Args:
		args: 명령줄 인자.

	Raises:
		SystemExit: 바깥에 여는데 계정도 접속 토큰도 없을 때.
	"""
	import uvicorn

	from heimdall.studio import logs
	from heimdall.studio.auth import TOKEN_ENV, has_users

	# 녹음 · 모델이 든 앱이라, 바깥에 열 때는 로그인 없이 아무나 들어오지 못하게 해요
	if args.host not in LOOPBACK and not (os.environ.get(TOKEN_ENV) or has_users()):
		raise SystemExit(
			f'{args.host} 로 열려면 먼저 heimdall-studio user add <아이디> --role admin 으로'
			f' 관리자 계정을 만들어 주세요 (스크립트만 쓰면 {TOKEN_ENV} 환경변수)'
		)
	cert, key = _ssl(args)
	logs.setup('api')
	# 로그는 logs.setup 이 정한 대로 (파일 + 표준 오류). 요청 줄은 API 가 사람 · 시간까지 남겨요
	uvicorn.run(
		'heimdall.studio.api:app',
		host=args.host,
		port=args.port,
		log_config=None,
		access_log=False,
		ssl_certfile=cert,
		ssl_keyfile=key,
	)


def _ssl(args: argparse.Namespace) -> tuple[str | None, str | None]:
	"""--tls 면 인증서 파일을 uvicorn 인자로 줘요. 바깥에 http 로 열면 경고만 해요.

	Args:
		args: 명령줄 인자.

	Returns:
		uvicorn 의 ssl_certfile · ssl_keyfile (http 면 둘 다 None).

	Raises:
		SystemExit: --tls 인데 인증서가 없을 때.
	"""
	from heimdall.studio import tls

	if not args.tls:
		if args.host not in LOOPBACK:
			print(
				'경고: http 로 바깥에 열면 비밀번호 · 쿠키가 암호화되지 않아요.'
				' heimdall-studio cert 로 인증서를 만들고 --tls 를 붙여 주세요',
				file=sys.stderr,
			)
		return None, None
	cert, key = tls.folder() / tls.CERT, tls.folder() / tls.KEY
	if not (cert.exists() and key.exists()):
		raise SystemExit(f'{cert} 가 없어요. 먼저 heimdall-studio cert 로 만들어 주세요')
	print(f'https 인증서 지문 (SHA-256): {tls.fingerprint(cert)}', file=sys.stderr)
	return str(cert), str(key)


def _cert(args: argparse.Namespace) -> None:
	"""https 용 자체 서명 인증서를 만들고 지문 · 웹 개발 서버 설정을 알려줘요.

	Args:
		args: 명령줄 인자.

	Raises:
		SystemExit: 이미 있는데 --force 가 없을 때 (새로 만들면 기기마다 경고를 다시 넘겨야 해요).
	"""
	from heimdall.studio import tls

	target = tls.folder()
	if (target / tls.CERT).exists() and not args.force:
		raise SystemExit(f'{target / tls.CERT} 가 이미 있어요. 새로 만들려면 --force 를 붙여요')
	names = tls.default_names() + args.name
	stamp = tls.make_cert(target, names)
	print(f'인증서를 만들었어요: {target}')
	print(f'  주소: {", ".join(dict.fromkeys(names))}')
	print(f'  지문 (SHA-256): {stamp}')
	distro = os.environ.get('WSL_DISTRO_NAME')
	if distro:
		windows = f'\\\\wsl.localhost\\{distro}' + str(target).replace('/', '\\')
		print(f'  Windows 웹 개발 서버: {tls.DIR_ENV}={windows}')


def _worker(args: argparse.Namespace) -> None:
	"""작업 워커를 띄워요.

	Args:
		args: 명령줄 인자.
	"""
	from heimdall.studio import logs
	from heimdall.studio.worker import work

	logs.setup(f'worker-{args.resource}')
	work(args.resource, once=args.once)


def _json(run: Callable[[argparse.Namespace], dict]) -> Callable[[argparse.Namespace], None]:
	"""결과를 JSON 한 줄로 내는 명령으로 감싸요 (학습 코어 CLI 와 같은 약속).

	Args:
		run: 결과 dict 를 돌려주는 명령.

	Returns:
		명령 처리기.
	"""

	def handle(args: argparse.Namespace) -> None:
		try:
			result = run(args)
		except Exception as e:  # 워커가 읽는 명령이라 모든 실패를 한 줄 JSON 으로 알려요
			traceback.print_exc()
			print(json.dumps({'error': f'{type(e).__name__}: {e}'}, ensure_ascii=False), flush=True)
			raise SystemExit(1) from e
		print(json.dumps(result, ensure_ascii=False), flush=True)

	return handle


def _pack(args: argparse.Namespace) -> dict:
	"""실험을 클라우드 패키지로 묶어요."""
	from heimdall.studio.cloud import build_pack

	return build_pack(args.experiment, args.out, args.audio)


def _unpack(args: argparse.Namespace) -> dict:
	"""클라우드 결과를 실험 폴더로 풀어요."""
	from heimdall.studio.cloud import unpack_result

	return unpack_result(args.result)


def _publish(args: argparse.Namespace) -> dict:
	"""모델 버전을 공개 패키지로 묶어요."""
	from heimdall.studio.publish import build_release

	return build_release(args.model, args.out)


def _ask_password() -> str:
	"""새 비밀번호를 두 번 물어요 (화면에 보이지 않게).

	Raises:
		SystemExit: 두 번 넣은 값이 다를 때.
	"""
	from getpass import getpass

	password = getpass('새 비밀번호: ')
	if getpass('한 번 더: ') != password:
		raise SystemExit('두 번 넣은 비밀번호가 달라요')
	return password


def _user(args: argparse.Namespace) -> None:
	"""로그인 계정을 만들거나(add) · 비밀번호를 다시 정하거나(password) · 목록을 봐요(list).

	Raises:
		SystemExit: 이름 · 비밀번호가 맞지 않거나 없는 사용자일 때.
	"""
	from heimdall.studio.audit import record
	from heimdall.studio.auth import LoginError, add_user, set_password
	from heimdall.studio.db import connect

	with connect() as conn:
		rows = conn.execute(
			'SELECT id, name, role, last_login FROM app_user ORDER BY id'
		).fetchall()
	if args.action == 'list':
		for row in rows:
			print(row['name'], row['role'], row['last_login'] or '-')
		return
	found = next((row for row in rows if row['name'] == args.name), None)
	try:
		if args.action == 'add':
			add_user(args.name, _ask_password(), args.role)
		elif found is None:
			raise SystemExit(f'{args.name} 계정이 없어요')
		else:
			set_password(found['id'], _ask_password())
	except LoginError as e:
		raise SystemExit(str(e)) from e
	record(f'CLI user {args.action}', actor='cli', target=args.name, detail={'role': args.role})
	print(f'{args.name}: 됐어요. 화면에서 로그인해 주세요')


def _parser() -> argparse.ArgumentParser:
	"""명령과 인자를 정의해요. 명령마다 handler 에 실행할 함수를 달아요."""
	parser = argparse.ArgumentParser(prog='heimdall-studio', description='Heimdall 스튜디오')
	parser.add_argument('--version', action='version', version=f'heimdall-studio {__version__}')
	commands = parser.add_subparsers(required=True)

	api = commands.add_parser('api', help='스튜디오 API 서버 (/api)')
	api.add_argument('--host', default='127.0.0.1')
	api.add_argument('--port', type=int, default=8400)
	api.add_argument('--tls', action='store_true', help='https 로 열기 (heimdall-studio cert)')
	api.set_defaults(handler=_api)

	cert = commands.add_parser('cert', help='https 용 자체 서명 인증서 만들기')
	cert.add_argument(
		'--name', action='append', default=[], help='다른 기기가 여는 주소 (IP · 이름, 여러 번)'
	)
	cert.add_argument('--force', action='store_true', help='있던 인증서를 새로 만들기')
	cert.set_defaults(handler=_cert)

	user = commands.add_parser('user', help='로그인 계정 만들기 · 비밀번호 다시 정하기 · 목록')
	user.add_argument('action', choices=['add', 'password', 'list'])
	user.add_argument('name', nargs='?', default='', help='아이디 (list 는 빼요)')
	user.add_argument('--role', choices=['admin', 'member'], default='member')
	user.set_defaults(handler=_user)

	worker = commands.add_parser('worker', help='작업 워커 (GPU 워커는 하나만)')
	worker.add_argument('--resource', choices=['cpu', 'gpu'], required=True)
	worker.add_argument('--once', action='store_true', help='할 일이 없으면 끝내기')
	worker.set_defaults(handler=_worker)

	pack = commands.add_parser('pack', help='실험을 클라우드 학습 패키지 zip 으로 묶기')
	pack.add_argument('experiment', type=int)
	pack.add_argument('out', type=Path)
	pack.add_argument('--audio', action='store_true', help='음성까지 넣기')
	pack.set_defaults(handler=_json(_pack))

	unpack = commands.add_parser('unpack', help='클라우드 result.tgz 를 실험 폴더로 풀기')
	unpack.add_argument('result', type=Path)
	unpack.set_defaults(handler=_json(_unpack))

	publish = commands.add_parser(
		'publish', help='모델 버전을 Hugging Face 공개 패키지 zip 으로 묶기'
	)
	publish.add_argument('model', type=int, help='모델 버전 id')
	publish.add_argument('out', type=Path)
	publish.set_defaults(handler=_json(_publish))
	return parser


def main() -> None:
	"""명령줄 진입점."""
	args = _parser().parse_args()
	args.handler(args)
