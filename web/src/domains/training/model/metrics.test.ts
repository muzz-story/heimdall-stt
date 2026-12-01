import { describe, expect, it } from 'vitest';

import { bestEval, checkpoints, peakVram, series } from './metrics';
import type { Progress } from './types';

const ROWS: Progress[] = [
	{ step: 10, of: 30, eta_s: 20, vram_gb: 1, loss: 1.2 },
	{ step: 10, of: 30, eta_s: 20, vram_gb: 1.5, epoch: 1, eval_cer: 0.2 },
	{ step: 20, of: 30, eta_s: 10, vram_gb: 1, loss: 0.8 },
	{ step: 20, of: 30, eta_s: 10, vram_gb: 1, epoch: 2, eval_cer: 0.1 },
	{ step: 30, of: 30, eta_s: 0, vram_gb: 1, epoch: 3, eval_cer: 0.15 },
];

describe('metrics', () =>
{
	it('keeps only rows that have the value', () =>
	{
		expect(series(ROWS, 'loss')).toEqual([{ x: 10, y: 1.2 }, { x: 20, y: 0.8 }]);
		expect(series(ROWS, 'eval_cer').map((point) => point.x)).toEqual([10, 20, 30]);
	});

	it('picks the lowest dev CER', () =>
	{
		expect(bestEval(ROWS)?.step).toBe(20);
		expect(bestEval([])).toBeUndefined();
	});

	it('lists checkpoints and marks only the best', () =>
	{
		expect(checkpoints(ROWS).map((point) => [point.epoch, point.best]))
			.toEqual([[1, false], [2, true], [3, false]]);
	});

	it('finds the VRAM peak', () =>
	{
		expect(peakVram(ROWS)).toBe(1.5);
		expect(peakVram([])).toBe(0);
	});
});
