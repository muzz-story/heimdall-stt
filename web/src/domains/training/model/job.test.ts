import { describe, expect, it } from 'vitest';

import { findRetry, jobLabel, pickJob, stepsDone } from './job';
import type { Job } from './types';

function job(id: number, status: Job['status'], input: Job['input'] = { experiment: 1, seed: 1 }): Job
{
	return {
		id,
		kind: 'train',
		input,
		resource: 'gpu',
		status,
		progress: { step: 830, of: 836, eta_s: 0, vram_gb: 1 },
		result: null,
		error: null,
		attempts: 1,
		created: '',
		started: null,
		finished: null,
		created_by: null,
	};
}

describe('job', () =>
{
	it('names a job by experiment, seed and batch', () =>
	{
		expect(jobLabel(job(3, 'done', { experiment: 1, seed: 2, batch_size: 32 })))
			.toBe('#3 · exp-001 · 시드 2 · 배치 32');
	});

	it('picks the asked job, then the running one, then the newest', () =>
	{
		const jobs = [job(5, 'done'), job(4, 'running'), job(3, 'done')];
		expect(pickJob(3, jobs)).toBe(3);
		expect(pickJob(null, jobs)).toBe(4);
		expect(pickJob(null, [job(5, 'done')])).toBe(5);
		expect(pickJob(null, [])).toBeNull();
	});

	it('finds the retry of the same experiment and seed', () =>
	{
		const first = job(1, 'failed');
		expect(findRetry(first, [job(2, 'done', { experiment: 2, seed: 1 }), job(3, 'running')])?.id).toBe(3);
		expect(findRetry(first, [first])).toBeUndefined();
	});

	it('fills the last steps of a finished job', () =>
	{
		expect(stepsDone(job(1, 'done'))).toBe(836);
		expect(stepsDone(job(1, 'running'))).toBe(830);
	});
});
