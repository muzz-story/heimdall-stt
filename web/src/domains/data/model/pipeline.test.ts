import { describe, expect, it } from 'vitest';

import {
	coverage,
	type EvalsetPreview,
	nextName,
	pipelineSteps,
	type PreprocessSummary,
	removedSeconds,
	type SplitPreview,
} from './pipeline';

const SUMMARY: PreprocessSummary = {
	before: { files: 3, seconds: 600 },
	after: { clips: 20, seconds: 420 },
	flags: { silence: 2 },
	flagged: [],
	settings: {
		sample_rate: 16000, max_clip_seconds: 30, min_silence_ms: 500, pad_ms: 200,
		silence_seconds: [3, 10],
	},
};

function split(envs: Record<string, number>): SplitPreview
{
	return { clips: 0, hours: 0, speakers: 1, envs };
}

describe('data pipeline', () =>
{
	it('describes preprocessing from the API settings', () =>
	{
		const steps = pipelineSteps(SUMMARY);
		expect(steps[0]?.desc).toContain('16kHz');
		expect(steps[1]?.desc).toBe('0.5초 넘게 조용하면 끊고, 앞뒤로 0.2초씩 여유를 남겨요');
		expect(steps[2]?.title).toBe('30초 이하로 자르기');
		expect(removedSeconds(SUMMARY)).toBe(180);
		expect(removedSeconds({ ...SUMMARY, after: { clips: 1, seconds: 900 } })).toBe(0);
	});

	it('picks the next free version name', () =>
	{
		const versions = [{ id: 'eval-v1', info: {} }, { id: 'eval-v3', info: {} }, { id: 'data-v9', info: {} }];
		expect(nextName(versions, 'eval-v')).toBe('eval-v4');
		expect(nextName([], 'data-v')).toBe('data-v1');
	});

	it('counts dev and test clips per recording environment', () =>
	{
		const preview: EvalsetPreview = {
			dev: split({ meeting: 3 }),
			test: split({ meeting: 1, '': 2 }),
			general: split({}),
			train: split({}),
			longform: { audio: 0 },
		};
		expect(coverage(preview)).toEqual([
			{ env: '(표시 없음)', dev: 0, test: 2 },
			{ env: 'meeting', dev: 3, test: 1 },
		]);
	});
});
