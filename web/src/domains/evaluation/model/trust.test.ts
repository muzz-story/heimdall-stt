import { describe, expect, it } from 'vitest';

import { holdCheck, rangeCheck, seedCheck, summarize } from './trust';

const BASE = { cer: 0.116, low: 0.104, high: 0.128, seeds: [0.116] };
const MINE = { cer: 0.081, low: 0.069, high: 0.093, seeds: [0.079, 0.081, 0.084] };
const WORDS = { ok: '망각 없음', bad: '나빠짐', desc: '' };

describe('trust', () =>
{
	it('says how much better the model is, with the basis', () =>
	{
		expect(summarize({ base: BASE, mine: MINE })).toMatchObject({
			tone: 'success',
			title: '내 모델이 원본보다 CER 3.5%p 낮아요 (dev · 시드 3회 평균)',
		});
		expect(summarize({ base: null, mine: null }).tone).toBe('neutral');
		expect(summarize({ base: BASE, mine: { ...BASE, seeds: [0.11] } }).title).toContain('오차 범위 안');
	});

	it('shows a placeholder until measured', () =>
	{
		expect(rangeCheck({ base: null, mine: null }).value).toBe('[측정 후 표시]');
		expect(seedCheck(null).state).toBe('측정 전');
	});

	it('checks the range, the seeds and what must not get worse', () =>
	{
		expect(rangeCheck({ base: BASE, mine: MINE })).toMatchObject({ state: '확인', value: '8.1% ±1.2%p' });
		expect(seedCheck(MINE)).toMatchObject({ state: '안정', value: '7.9% · 8.1% · 8.4%' });
		expect(seedCheck({ ...MINE, seeds: [0.08] }).state).toBe('시드 1회');
		expect(holdCheck('일반 성능', { base: BASE, mine: { ...BASE, cer: 0.12 } }, WORDS).state).toBe('망각 없음');
		expect(holdCheck('일반 성능', { base: BASE, mine: { ...BASE, cer: 0.13 } }, WORDS).tone).toBe('warning');
	});
});
