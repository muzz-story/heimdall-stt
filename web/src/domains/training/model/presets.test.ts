import { describe, expect, it } from 'vitest';

import {
	applyPreset,
	changedKeys,
	defaultSettings,
	fromConfig,
	PRESETS,
	runsHere,
	settingChips,
	toggleAugment,
} from './presets';

describe('presets', () =>
{
	it('changes only method, learning rate and batch when a preset is picked', () =>
	{
		const parent = fromConfig({ method: 'full', epochs: 0.3, batch_size: 8, grad_accum: 1 });
		const light = PRESETS.find((preset) => preset.method === 'decoder');
		const next = light ? applyPreset(parent, light) : parent;
		expect(next.epochs).toBe(0.3);
		expect(changedKeys(parent, next)).toEqual(['batch_size', 'grad_accum', 'method']);
	});

	it('counts one change when one augmentation is turned on', () =>
	{
		const before = defaultSettings();
		const after = { ...before, augment: toggleAugment(before.augment, 'phone', true) };
		expect(changedKeys(before, after)).toEqual(['augment.phone']);
		expect(settingChips(after)).toContain('전화 음질 0.2');
		expect(toggleAugment(after.augment, 'speed', false).speed).toBeNull();
	});

	it('runs full training here only for small models and nothing for cloud models', () =>
	{
		expect(runsHere('full', 'full')).toBe(true);
		expect(runsHere('partial', 'full')).toBe(false);
		expect(runsHere('partial', 'lora')).toBe(true);
		expect(runsHere('cloud', 'decoder')).toBe(false);
	});
});
