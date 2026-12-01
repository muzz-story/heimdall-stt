import { describe, expect, it } from 'vitest';

import { pickModel, speakerNames, srtTime, toSrt, toTxt } from './transcript';
import type { Segment } from './types';

const SEGMENTS: Segment[] = [
	{ start: 0, end: 1.5, text: '안녕하세요.', speaker: 'SPEAKER_01' },
	{ start: 1.5, end: 3661.25, text: '네.', speaker: 'SPEAKER_00' },
	{ start: 3661.25, end: 3662, text: '헤임달이에요.', speaker: 'SPEAKER_01' },
];

describe('transcript', () =>
{
	it('names speakers in the order they first speak', () =>
	{
		expect([...speakerNames(SEGMENTS).values()]).toEqual(['화자 A', '화자 B']);
		expect(speakerNames([{ start: 0, end: 1, text: 'x', speaker: null }]).size).toBe(0);
	});

	it('writes SRT time with hours and milliseconds', () =>
	{
		expect(srtTime(3661.25)).toBe('01:01:01,250');
		expect(srtTime(0.0004)).toBe('00:00:00,000');
	});

	it('writes TXT and SRT with speaker prefixes', () =>
	{
		expect(toTxt(SEGMENTS)).toBe('화자 A: 안녕하세요.\n화자 B: 네.\n화자 A: 헤임달이에요.\n');
		expect(toSrt(SEGMENTS.slice(0, 2))).toBe(
			'1\n00:00:00,000 --> 00:00:01,500\n화자 A: 안녕하세요.\n\n2\n00:00:01,500 --> 01:01:01,250\n화자 B: 네.\n',
		);
		expect(toTxt([{ start: 0, end: 1, text: '혼자', speaker: null }])).toBe('혼자\n');
	});

	it('keeps the picked model only while the server has it', () =>
	{
		const models = [{ name: 'a', default: false }, { name: 'b', default: true }];
		expect(pickModel(models, 'a')).toBe('a');
		expect(pickModel(models, 'gone')).toBe('b');
		expect(pickModel([], 'a')).toBe('');
	});
});
