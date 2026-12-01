import { describe, expect, it } from 'vitest';

import { logLines } from './jobLog';

describe('job log lines', () =>
{
	it('drops progress JSON and blank lines and keeps only the last state of a progress bar', () =>
	{
		const log = [
			'$ python -m heimdall.core train config.yaml --seed 1',
			'모델 불러오는 중: openai/whisper-tiny (lora)',
			'Loading weights:   0%|          | 0/167 [00:00<?, ?it/s]',
			'Loading weights: 100%|██████████| 167/167 [00:00<00:00, 3359.69it/s]',
			'',
			'데이터: 학습 52,251개 · dev 4개 클립',
			'{"step": 10, "of": 980, "eta_s": 1586, "vram_gb": 0.3}',
			'에폭 1 끝: dev 평가셋 채점 중',
		];
		expect(logLines(log)).toEqual([
			'$ python -m heimdall.core train config.yaml --seed 1',
			'모델 불러오는 중: openai/whisper-tiny (lora)',
			'Loading weights: 100%|██████████| 167/167 [00:00<00:00, 3359.69it/s]',
			'데이터: 학습 52,251개 · dev 4개 클립',
			'에폭 1 끝: dev 평가셋 채점 중',
		]);
	});
});
