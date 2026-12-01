import { describe, expect, it } from 'vitest';

import { formatBytes, formatClock, formatDelta, formatEta, formatPercent, formatPoints } from './format';

describe('format', () =>
{
	it('writes CER as a percent with one decimal', () =>
	{
		expect(formatPercent(0.0834)).toBe('8.3%');
	});

	it('writes CER differences in percent points', () =>
	{
		expect(formatPoints(-0.012)).toBe('1.2%p');
		expect(formatDelta(0.002)).toBe('+0.2%p');
		expect(formatDelta(-0.035)).toBe('-3.5%p');
		expect(formatDelta(0.0001)).toBe('±0.0%p');
	});

	it('writes clip time as mm:ss.s', () =>
	{
		expect(formatClock(7.43)).toBe('00:07.4');
		expect(formatClock(65)).toBe('01:05.0');
	});

	it('writes finish time and remaining time', () =>
	{
		const now = new Date(2026, 10, 25, 15, 31);
		expect(formatEta(540, now)).toBe('예상 완료 오후 3:40 · 약 9분 남음');
		expect(formatEta(4800, now)).toBe('예상 완료 오후 4:51 · 약 1시간 20분 남음');
		expect(formatEta(30, now)).toBe('곧 끝나요');
		expect(formatEta(3600, new Date(2026, 10, 25, 11, 0))).toBe('예상 완료 오후 12:00 · 약 1시간 남음');
	});

	it('writes bytes in 1000 units', () =>
	{
		expect(formatBytes(512)).toBe('512B');
		expect(formatBytes(1_234_000)).toBe('1.2MB');
		expect(formatBytes(340_000_000)).toBe('340MB');
		expect(formatBytes(5_500_000_000)).toBe('5.5GB');
	});
});
