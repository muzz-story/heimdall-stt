import { describe, expect, it } from 'vitest';

import { droppedText, importedSeeds, packFile, packJobs, resultJobs } from './cloud';
import type { Job } from './types';

function job(id: number, kind: string, extra: Partial<Job> = {}): Job
{
	return {
		id, kind, input: {}, resource: 'cpu', status: 'done', progress: null, result: null, error: null,
		attempts: 1, created: '', started: null, finished: null, created_by: null, ...extra,
	};
}

describe('cloud', () =>
{
	it('keeps pack jobs of the experiment only', () =>
	{
		const jobs = [job(3, 'cloud_pack', { input: { experiment: 2 } }), job(2, 'cloud_pack', { input: { experiment: 1 } }),
			job(1, 'train', { input: { experiment: 2 } })];
		expect(packJobs(jobs, 2).map((item) => item.id)).toEqual([3]);
	});

	it('keeps unfinished results and finished ones of the experiment', () =>
	{
		const jobs = [job(4, 'cloud_result', { status: 'running' }), job(3, 'cloud_result', { result: { experiment: 1 } }),
			job(2, 'cloud_result', { result: { experiment: 2 } }), job(1, 'cloud_result', { status: 'failed' })];
		expect(resultJobs(jobs, 2).map((item) => item.id)).toEqual([4, 2, 1]);
	});

	it('writes dropped sources, file name and imported seeds', () =>
	{
		expect(droppedText({ 'aihub-call': 1200, pub: 3 })).toBe('aihub-call 1,200클립 · pub 3클립');
		expect(droppedText({})).toBe('');
		const done = job(9, 'cloud_pack', { result: { done: '/data/exports/cloud-exp-002-job-9.zip' } });
		expect(packFile(done)).toBe('cloud-exp-002-job-9.zip');
		const imported = job(10, 'cloud_result', { result: { runs: [{ seed: 1 }, { seed: 2 }] } });
		expect(importedSeeds(imported)).toBe('seed 1 · 2');
		expect(importedSeeds(job(11, 'cloud_result'))).toBe('');
	});
});
