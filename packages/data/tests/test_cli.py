"""heimdall-data 명령줄 테스트."""

import subprocess
import sys

import pytest

from heimdall.data.cli import main


def test_version_flag_exits_cleanly(monkeypatch: pytest.MonkeyPatch) -> None:
	"""--version 은 버전을 보여주고 정상 종료해요."""
	monkeypatch.setattr('sys.argv', ['heimdall-data', '--version'])
	with pytest.raises(SystemExit) as exit_info:
		main()
	assert exit_info.value.code == 0


def test_runs_as_module() -> None:
	"""python -m heimdall.data 로도 heimdall-data 명령과 똑같이 실행돼요."""
	result = subprocess.run(
		[sys.executable, '-m', 'heimdall.data', '--version'],
		capture_output=True,
		text=True,
		check=True,
	)
	assert result.stdout.startswith('heimdall-data ')


@pytest.mark.usefixtures('data_root')
def test_failure_prints_error_json(
	monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
	"""실패하면 마지막 줄에 {"error": ...} 를 내고 1 로 끝나요."""
	monkeypatch.setattr('sys.argv', ['heimdall-data', 'dataset', 'data-v1', '--evalset', 'none'])
	with pytest.raises(SystemExit) as exit_info:
		main()
	assert exit_info.value.code == 1
	assert '"error"' in capsys.readouterr().out.strip().splitlines()[-1]
