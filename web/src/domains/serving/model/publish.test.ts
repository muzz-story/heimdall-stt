import { describe, expect, it } from 'vitest';

import { modelLabel, type ModelVersion, publishable, type ReleaseJob, releaseJobs } from './publish';

function model(id: number, kind: string, run: number | null, parent: number | null, path = '/m/x'): ModelVersion
{
	return { id, kind, run, parent, path, experiment: 1, seed: 1 };
}

describe('publish', () =>
{
	it('offers trained, merged and converted models but no adapters, CT2 first', () =>
	{
		const models = [model(1, 'lora', 1, null), model(2, 'merged', null, 1), model(3, 'ct2-int8', null, 2)];
		const orphan = model(4, 'merged', null, null);
		expect(publishable([...models, orphan, model(5, 'full', 2, null)]).map((m) => m.id)).toEqual([3, 5, 2]);
	});

	it('names models by folder, and training results by seed', () =>
	{
		expect(modelLabel(model(3, 'ct2-int8', null, 2, '/d/models/job-8-ct2-int8'))).toBe('#3 · ct2-int8 · job-8-ct2-int8');
		expect(modelLabel(model(1, 'full', 1, null, '/d/runs/seed-1/final'))).toBe('#1 · full · 시드 1 학습 결과');
	});

	it('keeps the last three packages of the picked model', () =>
	{
		const job = (id: number, version: number, kind = 'publish_pack'): ReleaseJob => (
			{ id, kind, status: 'done', input: { model_version: version }, result: null, error: null }
		);
		const jobs = [job(9, 3), job(8, 2), job(7, 3, 'cloud_pack'), job(6, 3), job(5, 3), job(4, 3)];
		expect(releaseJobs(jobs, 3).map((j) => j.id)).toEqual([9, 6, 5]);
	});
});
