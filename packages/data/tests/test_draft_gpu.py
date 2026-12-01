"""GPU 스모크 테스트: 작은 Whisper 로 new 클립에만 AI 초안이 달리는지 봐요.

평소 테스트에서는 빠지고, GPU 가 있는 곳(WSL)에서 `uv run pytest -m gpu` 로 돌려요.
"""

from pathlib import Path

import numpy as np
import pytest
import soundfile as sf
import torch

from heimdall.core.data import SAMPLE_RATE
from heimdall.data.draft import draft_all
from heimdall.data.records import AudioFile, ClipRecord, add_audio, load_clips

pytestmark = [
	pytest.mark.gpu,
	pytest.mark.skipif(not torch.cuda.is_available(), reason='GPU 가 없어요'),
]


def test_draft_fills_only_new_clips(data_root: Path) -> None:
	"""new 클립은 draft 가 되고 확률이 붙어요. 사람이 확정한 클립은 그대로예요."""
	(data_root / 'clips').mkdir()
	rng = np.random.default_rng(0)
	records = []
	for n, status in enumerate(['new', 'new', 'new', 'confirmed']):
		clip = f'clips/a-{n:04d}.wav'
		sf.write(data_root / clip, rng.normal(0, 0.1, SAMPLE_RATE).astype(np.float32), SAMPLE_RATE)
		records.append(
			ClipRecord(
				clip=clip,
				text='확정',
				source='own-rec',
				audio='a',
				start=n,
				end=n + 1,
				status=status,  # pyright: ignore[reportArgumentType]
			)
		)
	add_audio(AudioFile(id='a', source='own-rec', origin='x', sha256='a', seconds=4), records)
	# 배치(2)보다 클립이 많아서 배치를 나눠 도는 곳까지 지나가요
	assert draft_all('openai/whisper-tiny', batch_size=2) == {'audio': 1, 'clips': 3}
	drafted = load_clips('a')
	assert [r.status for r in drafted] == ['draft', 'draft', 'draft', 'confirmed']
	assert drafted[-1].text == '확정'
	assert all(r.confidence is None or 0 <= r.confidence <= 1 for r in drafted[:3])
	for record in drafted[:3]:
		assert ' '.join(word for word, _ in record.words) == record.text
		assert all(0 <= prob <= 1 for _, prob in record.words)
	assert draft_all('openai/whisper-tiny') == {'audio': 0, 'clips': 0}
