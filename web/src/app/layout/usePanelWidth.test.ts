import { describe, expect, it } from 'vitest';

import { clampWidth, MAX_WIDTH, MIN_WIDTH } from './usePanelWidth';

describe('assistant panel width', () =>
{
	it('stays between the limits and never takes more than half the window', () =>
	{
		expect(clampWidth(100, 1920)).toBe(MIN_WIDTH);
		expect(clampWidth(500.4, 1920)).toBe(500);
		expect(clampWidth(5000, 1920)).toBe(MAX_WIDTH);
		expect(clampWidth(700, 1200)).toBe(600);
		expect(clampWidth(700, 500)).toBe(MIN_WIDTH);
	});
});
