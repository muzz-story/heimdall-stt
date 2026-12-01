"""GPU 스모크 테스트: 작은 모델로 학습 → 채점 → int8 변환을 heimdall 명령 그대로 끝까지 돌려요.

품질은 보지 않아요. 라이브러리끼리 맞물리는 곳(저장 파일 · 변환 결과 · 엔진)이 안 깨졌는지만 봐요.
평소 테스트에서는 빠지고, GPU 가 있는 곳(WSL)에서 `uv run pytest -m gpu` 로 돌려요.
처음 한 번은 openai/whisper-tiny(약 150MB)를 내려받아요.
"""

import json
from pathlib import Path

import numpy as np
import pytest
import soundfile as sf
import torch
import yaml
from transformers import WhisperForConditionalGeneration, WhisperProcessor

from heimdall.core.cli import main
from heimdall.core.data import SAMPLE_RATE
from heimdall.core.evaluate import EvalReport

pytestmark = [
	pytest.mark.gpu,
	pytest.mark.skipif(not torch.cuda.is_available(), reason='GPU 가 없어요'),
]

TINY = 'openai/whisper-tiny'

TEXTS = [
	'안녕하세요',
	'오늘 날씨가 좋아요',
	'회의를 시작할게요',
	'다음 주에 봬요',
	'감사합니다',
	'네',
]


def _write_config(root: Path, method: str, epochs: int = 3, base: str = TINY) -> Path:
	"""합성 음성 6개 · 잡음 2개 · train(4) / dev(2) manifest · 규칙서 · config.yaml 을 만들어요.

	경로는 모두 절대 경로라 데이터 폴더(HEIMDALL_DATA_ROOT)와 상관없이 돌아요.

	Args:
		root: 파일을 만들 임시 폴더.
		method: 학습 방식 (full · decoder · lora).
		epochs: 학습 에폭 수. 에폭마다 2스텝이에요.
		base: 베이스 모델 이름이나 폴더.

	Returns:
		config.yaml 경로.
	"""
	rng = np.random.default_rng(0)
	rows = []
	for i, text in enumerate(TEXTS):
		clip = root / f'clip-{i}.wav'
		# 품질은 안 보니 진짜 말소리 대신 1초짜리 잡음이면 충분해요
		sf.write(clip, rng.normal(0, 0.1, SAMPLE_RATE).astype(np.float32), SAMPLE_RATE)
		rows.append(json.dumps({'clip': str(clip), 'text': text, 'env': 'meeting'}))
	(root / 'noise').mkdir(exist_ok=True)
	# 클립보다 짧은 잡음(이어 붙이기)과 긴 잡음(잘라 읽기)을 하나씩 둬요
	for name, length in [('short', SAMPLE_RATE // 2), ('long', SAMPLE_RATE * 3)]:
		noise = rng.uniform(-0.1, 0.1, length).astype(np.float32)
		sf.write(root / 'noise' / f'{name}.wav', noise, SAMPLE_RATE)
	(root / 'train.jsonl').write_text('\n'.join(rows[:4]), encoding='utf-8')
	(root / 'dev.jsonl').write_text('\n'.join(rows[4:]), encoding='utf-8')
	(root / 'rulebook.yaml').write_text('version: test\n', encoding='utf-8')
	config = {
		'base_model': base,
		'method': method,
		'train_manifest': str(root / 'train.jsonl'),
		'dev_manifest': str(root / 'dev.jsonl'),
		'rulebook': str(root / 'rulebook.yaml'),
		'epochs': epochs,
		'batch_size': 2,
		'grad_accum': 1,
		# 증강 코드가 학습 중에 꼭 한 번은 돌게 확률을 높여요
		'augment': {'noise': {'dir': str(root / 'noise'), 'prob': 1.0}, 'phone': 0.5},
	}
	path = root / 'config.yaml'
	path.write_text(yaml.safe_dump(config), encoding='utf-8')
	return path


def _fp16_copy(out_dir: Path) -> str:
	"""whisper-tiny 를 fp16 으로 저장한 복사본을 만들어요. turbo 가 이렇게 저장돼 있어요.

	Args:
		out_dir: 복사본을 저장할 폴더.

	Returns:
		베이스 모델로 쓸 폴더 경로.
	"""
	model = WhisperForConditionalGeneration.from_pretrained(TINY, dtype=torch.float16)
	model.save_pretrained(str(out_dir))
	WhisperProcessor.from_pretrained(TINY).save_pretrained(str(out_dir))
	return str(out_dir)


def _heimdall(
	monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str], *args: str
) -> str:
	"""heimdall 명령을 실행하고 표준 출력 마지막 줄(결과 JSON)을 돌려줘요.

	Args:
		monkeypatch: 명령줄 인자를 바꿀 pytest 도구.
		capsys: 표준 출력을 받을 pytest 도구.
		*args: heimdall 뒤에 붙일 인자.

	Returns:
		결과 JSON 한 줄.
	"""
	monkeypatch.setattr('sys.argv', ['heimdall', *args])
	main()
	return capsys.readouterr().out.splitlines()[-1]


@pytest.mark.parametrize('method', ['full', 'lora'])
def test_train_eval_convert(
	method: str, tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
	"""학습 → int8 변환 → 두 엔진 채점이 끝까지 돌고, 다음 단계가 읽을 파일을 다 남겨요."""
	# 체크포인트가 3개 생겨야 "최고 + 마지막만 남기기"를 확인할 수 있어요
	# turbo 처럼 fp16 으로 저장된 베이스도 학습 · 합치기가 되는지 lora 쪽에서 봐요
	base = TINY if method == 'full' else _fp16_copy(tmp_path / 'tiny-fp16')
	config = _write_config(tmp_path, method, epochs=3, base=base)
	final = Path(json.loads(_heimdall(monkeypatch, capsys, 'train', str(config)))['done'])
	run = final.parent
	assert (run / 'env.json').exists()
	assert (run / 'metrics.jsonl').exists()
	# 이어서 학습할 마지막(6스텝) 체크포인트와 final 로 고른 최고 체크포인트가 둘 다 남아야 해요
	checkpoints = run / 'checkpoints'
	state = json.loads((checkpoints / 'checkpoint-6' / 'trainer_state.json').read_text('utf-8'))
	assert Path(state['best_model_checkpoint']).exists()
	assert len(list(checkpoints.glob('checkpoint-*'))) == 2

	ct2 = tmp_path / 'ct2-int8'
	_heimdall(monkeypatch, capsys, 'convert', str(final), str(ct2))
	assert (ct2 / 'model.bin').exists()
	# faster-whisper 는 mel 개수를 이 파일에서 읽어요 (transformers v5 는 따로 안 만들어요)
	assert (ct2 / 'preprocessor_config.json').exists()

	# lora 는 final 이 어댑터라, 채점이 베이스에 메모리에서 합쳐 받아써요
	for model, engine in [(final, 'transformers'), (ct2, 'ct2')]:
		line = _heimdall(
			monkeypatch,
			capsys,
			'eval',
			str(model),
			'--manifest',
			str(tmp_path / 'dev.jsonl'),
			'--rulebook',
			str(tmp_path / 'rulebook.yaml'),
		)
		report = EvalReport.model_validate_json(line)
		assert report.engine == engine
		assert report.overall.clips == 2
		assert set(report.by_env) == {'meeting'}
		assert len(report.clips) == 2


def test_resume_continues_from_last_checkpoint(
	tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
	"""2에폭 뒤 epochs 를 3 으로 늘려 --resume 하면 처음부터가 아니라 3에폭째만 더 돌아요."""
	config = _write_config(tmp_path, 'lora', epochs=2)
	_heimdall(monkeypatch, capsys, 'train', str(config))
	_write_config(tmp_path, 'lora', epochs=3)
	final = Path(
		json.loads(_heimdall(monkeypatch, capsys, 'train', str(config), '--resume'))['done']
	)
	assert (final.parent / 'checkpoints' / 'checkpoint-6').exists()
	logs = (final.parent / 'metrics.jsonl').read_text('utf-8').splitlines()
	# 처음부터 다시 돌았다면 dev 채점이 2 + 3 = 5번 찍혀요
	assert sum('eval_cer' in line for line in logs) == 3


def test_bench_reports_eta(
	tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
	"""bench 가 20스텝을 돌고 스텝당 시간 · 전체 스텝 · VRAM 을 내요."""
	config = _write_config(tmp_path, 'lora')
	result = json.loads(_heimdall(monkeypatch, capsys, 'bench', str(config)))['bench']
	assert result['s_per_step'] > 0
	assert result['full_steps'] == 6
	assert result['vram_gb'] > 0
