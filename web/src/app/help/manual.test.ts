import { describe, expect, it } from 'vitest';

import { manualFor, MANUALS } from './manual';

describe('manualFor', () =>
{
	it('picks the new-experiment and cloud manuals inside step 7', () =>
	{
		expect(manualFor('train', 'new').title).toBe('7단계 · 새 실험');
		expect(manualFor('train', 'cloud').title).toBe('7-1 · 클라우드 학습 패키지');
		expect(manualFor('train', '12').title).toBe('7단계 · 학습');
	});

	it('gives every screen a summary and at least one step', () =>
	{
		for (const manual of Object.values(MANUALS))
		{
			expect(manual.summary.length).toBeGreaterThan(0);
			expect(manual.steps.length).toBeGreaterThan(0);
		}
	});
});
