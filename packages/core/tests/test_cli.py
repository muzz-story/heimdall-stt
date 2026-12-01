"""heimdall 명령줄 테스트."""

import subprocess
import sys

import pytest

from heimdall.core.cli import main


def test_version_flag_exits_cleanly(monkeypatch: pytest.MonkeyPatch) -> None:
	"""--version 은 버전을 보여주고 정상 종료해요."""
	monkeypatch.setattr('sys.argv', ['heimdall', '--version'])
	with pytest.raises(SystemExit) as exit_info:
		main()
	assert exit_info.value.code == 0


def test_runs_as_module() -> None:
	"""python -m heimdall.core 로도 heimdall 명령과 똑같이 실행돼요."""
	result = subprocess.run(
		[sys.executable, '-m', 'heimdall.core', '--version'],
		capture_output=True,
		text=True,
		check=True,
	)
	assert result.stdout.startswith('heimdall ')
