import { describe, expect, it } from 'vitest';

import { align, sentenceRows } from './sentences';
import type { ClipResult } from './types';

function result(clip: string, hyp: string, errors: number): ClipResult
{
	return { clip, env: '', ref: '오후 3시', hyp, errors, chars: 5 };
}

describe('sentences', () =>
{
	it('marks wrong, extra and missing characters', () =>
	{
		expect(align('오후 3시', '오후 3시')).toEqual([{ text: '오후 3시', kind: 'same' }]);
		expect(align('오후 3시', '오후 세시')).toEqual([
			{ text: '오후 ', kind: 'same' },
			{ text: '세', kind: 'wrong' },
			{ text: '시', kind: 'same' },
		]);
		expect(align('회의실', '회의')).toEqual([
			{ text: '회의', kind: 'same' },
			{ text: '실', kind: 'missing' },
		]);
		expect(align('', '감사')).toEqual([{ text: '감사', kind: 'wrong' }]);
	});

	it('pairs clips of both models and keeps the order of mine', () =>
	{
		const base = [result('a.wav', '오후 세시', 1)];
		const mine = [result('b.wav', '오후 3시', 0), result('a.wav', '오후 3시', 0)];
		const rows = sentenceRows(base, mine);
		expect(rows.map((row) => [row.clip, row.base?.errors, row.mine?.errors])).toEqual([
			['b.wav', undefined, 0],
			['a.wav', 1, 0],
		]);
	});
});
