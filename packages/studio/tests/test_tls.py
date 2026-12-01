"""https 인증서 테스트: 주소 · 키 권한 · 지문, 있던 인증서를 지키는 cert 명령."""

import stat
import sys
from pathlib import Path

import pytest
from cryptography import x509

from heimdall.studio import cli, tls


def test_make_cert_names_key_mode_and_fingerprint(tmp_path: Path) -> None:
	"""IP · 이름을 한 번씩 넣고, 키는 600, 지문은 파일에서 다시 읽은 값과 같아요."""
	target = tmp_path / 'tls'
	stamp = tls.make_cert(target, ['localhost', '192.168.0.10', 'localhost'])
	cert = x509.load_pem_x509_certificate((target / tls.CERT).read_bytes())
	names = cert.extensions.get_extension_for_class(x509.SubjectAlternativeName).value
	assert names.get_values_for_type(x509.DNSName) == ['localhost']
	assert [str(ip) for ip in names.get_values_for_type(x509.IPAddress)] == ['192.168.0.10']
	assert stat.S_IMODE((target / tls.KEY).stat().st_mode) == 0o600
	assert stamp == tls.fingerprint(target / tls.CERT)
	assert len(stamp.split(':')) == 32


def test_cert_command_keeps_an_existing_cert_unless_forced(
	tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
	"""이미 있으면 덮어쓰지 않고, --force 면 새 지문으로 바꿔요."""
	monkeypatch.setenv(tls.DIR_ENV, str(tmp_path))
	monkeypatch.setattr(sys, 'argv', ['heimdall-studio', 'cert', '--name', '10.0.0.5'])
	cli.main()
	first = tls.fingerprint(tmp_path / tls.CERT)
	with pytest.raises(SystemExit):
		cli.main()
	assert tls.fingerprint(tmp_path / tls.CERT) == first
	monkeypatch.setattr(sys, 'argv', ['heimdall-studio', 'cert', '--force'])
	cli.main()
	assert tls.fingerprint(tmp_path / tls.CERT) != first
