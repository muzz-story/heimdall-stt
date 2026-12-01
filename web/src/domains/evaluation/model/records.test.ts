import { describe, expect, it } from 'vitest';

import { changeText, recordRows } from './records';
import { EXPERIMENT, model, score } from './testData';

const CHILD = { ...EXPERIMENT, id: 2, parent: 1, changes: [{ key: 'learning_rate', a: 1e-5, b: 5e-5 }] };

describe('records', () =>
{
	it('writes what changed against the parent', () =>
	{
		expect(changeText(EXPERIMENT)).toBe('처음 실험');
		expect(changeText(CHILD)).toBe('learning_rate 0.00001 → 0.00005');
		expect(changeText({ ...CHILD, changes: [] })).toContain('바꾼 것 없음');
	});

	it('judges each experiment against its parent and marks the best', () =>
	{
		const models = [model(1), model(2, { experiment: 2, seed: 1 })];
		const scores = [
			score(2, { model_version: 2, cer: 0.3, low: 0.28, high: 0.32 }),
			score(1, { model_version: 1, cer: 0.1 }),
		];
		const rows = recordRows([CHILD, EXPERIMENT], models, scores);
		expect(rows.map((row) => row.verdict.label)).toEqual(['나빠짐', '현재 최고']);
		expect(rows[1]?.dev?.cer).toBe(0.1);
	});

	it('flags experiments that changed more than one thing', () =>
	{
		const two = { ...CHILD, changes: [...CHILD.changes, { key: 'epochs', a: 1, b: 2 }] };
		expect(recordRows([two], [], [])[0]?.verdict).toEqual({ label: '바꾼 것 2개', tone: 'warning' });
	});
});
