"""스튜디오를 https 로 여는 자체 서명 인증서예요.

같은 네트워크의 다른 기기가 비밀번호 · 세션 쿠키를 암호화해서 보내게 해요. 공인 기관이 서명한
인증서가 아니라서 브라우저가 기기마다 처음 한 번 경고를 보여요. 경고 화면의 인증서 지문(SHA-256)이
만들 때 찍힌 지문과 같은지 보고 넘어가요.

API(`heimdall-studio api --tls`)와 웹 개발 서버(`HEIMDALL_TLS_DIR`)가 같은 파일을 읽어요.
"""

import datetime as dt
import ipaddress
import os
import socket
from pathlib import Path
from typing import Final

from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.x509.oid import ExtendedKeyUsageOID, NameOID

DIR_ENV: Final = 'HEIMDALL_TLS_DIR'
"""인증서 폴더를 바꿀 때 쓰는 환경변수 (웹 개발 서버도 이 이름으로 찾아요)."""

CERT: Final = 'cert.pem'
"""인증서 파일 이름."""

KEY: Final = 'key.pem'
"""개인 키 파일 이름 (600)."""

DAYS: Final = 825
"""유효 기간. Apple 기기가 받아 주는 가장 긴 기간이에요."""


def folder() -> Path:
	"""인증서 폴더예요. 기본은 `~/.config/heimdall/tls` 예요."""
	return Path(os.environ.get(DIR_ENV) or Path.home() / '.config' / 'heimdall' / 'tls')


def default_names() -> list[str]:
	"""인증서에 늘 넣는 이름이에요 (이 PC 이름 · 루프백)."""
	host = socket.gethostname()
	return ['localhost', '127.0.0.1', '::1', host, f'{host}.local']


def _alt_name(name: str) -> x509.GeneralName:
	"""IP 면 IP 로, 아니면 도메인 이름으로 넣어요."""
	try:
		return x509.IPAddress(ipaddress.ip_address(name))
	except ValueError:
		return x509.DNSName(name)


def _write_key(path: Path, key: ec.EllipticCurvePrivateKey) -> None:
	"""개인 키를 이 사용자만 읽게 써요 (처음부터 600 이라 잠깐도 열리지 않아요)."""
	fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
	with os.fdopen(fd, 'wb') as file:
		file.write(
			key.private_bytes(
				serialization.Encoding.PEM,
				serialization.PrivateFormat.PKCS8,
				serialization.NoEncryption(),
			)
		)
	path.chmod(0o600)


def fingerprint(cert: Path) -> str:
	"""인증서 SHA-256 지문이에요 (브라우저 경고 화면에서 보는 모양, AA:BB:…)."""
	loaded = x509.load_pem_x509_certificate(cert.read_bytes())
	return loaded.fingerprint(hashes.SHA256()).hex(':').upper()


def make_cert(target: Path, names: list[str]) -> str:
	"""자체 서명 서버 인증서와 키를 만들어요. 있던 파일은 덮어써요.

	Args:
		target: 인증서 폴더.
		names: 다른 기기가 여는 주소들 (도메인 이름 · IP). 겹치면 한 번만 넣어요.

	Returns:
		새 인증서의 SHA-256 지문.
	"""
	key = ec.generate_private_key(ec.SECP256R1())
	subject = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, 'Heimdall Studio')])
	now = dt.datetime.now(dt.UTC)
	cert = (
		x509.CertificateBuilder()
		.subject_name(subject)
		.issuer_name(subject)
		.public_key(key.public_key())
		.serial_number(x509.random_serial_number())
		.not_valid_before(now - dt.timedelta(minutes=5))
		.not_valid_after(now + dt.timedelta(days=DAYS))
		.add_extension(
			x509.SubjectAlternativeName([_alt_name(name) for name in dict.fromkeys(names)]),
			critical=False,
		)
		.add_extension(x509.BasicConstraints(ca=False, path_length=None), critical=True)
		.add_extension(x509.ExtendedKeyUsage([ExtendedKeyUsageOID.SERVER_AUTH]), critical=False)
		.sign(key, hashes.SHA256())
	)
	target.mkdir(parents=True, exist_ok=True, mode=0o700)
	_write_key(target / KEY, key)
	(target / CERT).write_bytes(cert.public_bytes(serialization.Encoding.PEM))
	return fingerprint(target / CERT)
