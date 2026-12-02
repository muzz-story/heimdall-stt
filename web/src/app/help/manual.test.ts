import { describe, expect, it } from 'vitest';

import { manualFor, MANUALS } from './manual';
import { MANUALS_EN } from './manual.en';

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

	it('keeps the English manual in step with the Korean one', () =>
	{
		for (const [key, manual] of Object.entries(MANUALS))
		{
			const english = MANUALS_EN[key as keyof typeof MANUALS];
			expect([english.steps.length, english.tips.length, english.cautions?.length])
				.toEqual([manual.steps.length, manual.tips.length, manual.cautions?.length]);
		}
	});
});
