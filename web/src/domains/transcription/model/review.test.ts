import { describe, expect, it } from 'vitest';

import {
	confirmedTranscript,
	isLowWord,
	nextVersion,
	reviewProgress,
	toggleFlag,
	withVersion,
} from './review';

describe('review', () =>
{
	it('counts confirmed and reviewed clips as done', () =>
	{
		expect(reviewProgress({ draft: 2, confirmed: 5, reviewed: 1 }))
			.toEqual({ done: 6, total: 8, draft: 2, empty: 0 });
		expect(reviewProgress({})).toEqual({ done: 0, total: 0, draft: 0, empty: 0 });
	});

	it('toggles a flag once', () =>
	{
		expect(toggleFlag(['noise'], 'noise', true)).toEqual(['noise']);
		expect(toggleFlag(['noise'], 'overlap', true)).toEqual(['noise', 'overlap']);
		expect(toggleFlag(['noise', 'overlap'], 'noise', false)).toEqual(['overlap']);
	});

	it('saves silence as an empty transcript', () =>
	{
		expect(confirmedTranscript(' 안녕하세요 ', []).text).toBe('안녕하세요');
		expect(confirmedTranscript('안녕하세요', ['silence']))
			.toEqual({ text: '', status: 'confirmed', flags: ['silence'] });
	});

	it('names the next rulebook version and writes it into the text', () =>
	{
		expect(nextVersion('v1', ['v1'])).toBe('v2');
		expect(nextVersion('v1', ['v1', 'v2'])).toBe('v3');
		expect(nextVersion('meeting', ['meeting'])).toBe('meeting-2');
		expect(withVersion('version: v1\nremove_spaces: true\n', 'v2'))
			.toBe('version: v2\nremove_spaces: true\n');
		expect(withVersion('replace: []\n', 'v2')).toBe('version: v2\nreplace: []\n');
	});

	it('marks words under the threshold', () =>
	{
		expect(isLowWord(0.59)).toBe(true);
		expect(isLowWord(0.6)).toBe(false);
	});
});
