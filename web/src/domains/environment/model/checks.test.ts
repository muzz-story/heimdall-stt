import { describe, expect, it } from 'vitest';

import { checklist, methodRows } from './checks';
import type { Env } from './types';

const ENV: Env = {
	gpus: [{
		name: 'RTX 4060', kind: 'cuda', memory_factor: 1, vram_gb: 8, free_gb: 5, driver: '581.57', presets: ['light'],
	}],
	data_root: '/home/me/heimdall',
	disk_free_gb: 120,
	python: '3.12.3',
	os: 'Linux',
	wsl: true,
	packages: { torch: '2.15.0', transformers: '5.0.0', peft: '0.22.0', bitsandbytes: null },
	preset_vram_gb: { light: 4, balanced: 5.5, max: 24 },
};

describe('environment checks', () =>
{
	it('fits methods by free VRAM, then by total VRAM, else cloud', () =>
	{
		expect(methodRows(ENV).map((row) => row.fit)).toEqual(['now', 'tight', 'cloud']);
		expect(methodRows({ ...ENV, gpus: [] }).every((row) => row.fit === 'cloud')).toBe(true);
	});

	it('doubles the need on an Apple GPU and says Mac in the checklist', () =>
	{
		const mac: Env = {
			...ENV,
			os: 'Darwin',
			wsl: false,
			gpus: [{ name: 'Apple M1', kind: 'mps', memory_factor: 2, vram_gb: 16, free_gb: 10, driver: 'Metal', presets: [] }],
		};
		expect(methodRows(mac).map((row) => [row.need_gb, row.fit])).toEqual([[8, 'now'], [11, 'tight'], [48, 'cloud']]);
		expect(checklist(mac).slice(0, 2).map((item) => [item.label, item.done])).toEqual([
			['Apple GPU (Metal)', true],
			['macOS', true],
		]);
	});

	it('marks the checklist from what the studio reads', () =>
	{
		const items = checklist(ENV);
		expect(items.map((item) => item.done)).toEqual([true, true, false, null]);
		expect(items[2]?.detail).toBe('없음: bitsandbytes');
		expect(items[3]?.detail).toContain('3.0GB');
	});
});
