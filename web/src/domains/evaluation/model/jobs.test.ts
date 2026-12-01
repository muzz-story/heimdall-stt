import { describe, expect, it } from 'vitest';

import { experimentJobs, jobName, jobProgressText } from './jobs';
import { EXPERIMENT, model } from './testData';
import type { EvalJob } from './types';

function job(id: number, kind: string, input: EvalJob['input']): EvalJob
{
	return { id, kind, status: 'failed', input, progress: null, error: null };
}

describe('evaluation jobs', () =>
{
	// 최근 것부터: CT2(3, 부모 2) → 합친 모델(2, 부모 1) → 시드 모델(1), 다른 실험 모델(9)
	const models = [
		model(3, { parent: 2, kind: 'ct2-int8', experiment: null, seed: null }),
		model(2, { parent: 1, kind: 'merged', experiment: null, seed: null }),
		model(1, { kind: 'lora' }),
		model(9, { experiment: 7 }),
	];

	it('keeps jobs of the base model on this evalset and of this experiment model family', () =>
	{
		const jobs = [
			job(6, 'evaluate', { model: '/m/3', model_version: 3, split: 'dev', evalset: 'eval-v2' }),
			job(5, 'evaluate', { model: '/m/9', model_version: 9, split: 'dev', evalset: 'eval-v2' }),
			job(4, 'merge', { model_version: 1 }),
			job(3, 'evaluate', { model: 'openai/whisper-tiny', split: 'general', evalset: 'eval-v2' }),
			job(2, 'evaluate', { model: 'openai/whisper-tiny', split: 'dev', evalset: 'eval-v1' }),
		];
		expect(experimentJobs(jobs, models, EXPERIMENT).map((item) => item.id)).toEqual([6, 4, 3]);
	});

	it('names jobs by what they score and which model', () =>
	{
		const dev = job(1, 'evaluate', { model: '/m/1', model_version: 1, split: 'dev' });
		expect(jobName(dev, models, EXPERIMENT)).toBe('dev 채점 · 시드 1');
		const base = job(2, 'evaluate', { model: 'openai/whisper-tiny', split: 'general' });
		expect(jobName(base, models, EXPERIMENT)).toBe('일반 체크셋 채점 · 원본 openai/whisper-tiny');
		const ct2 = job(3, 'evaluate', { model: '/m/3', model_version: 3, split: 'dev' });
		expect(jobName(ct2, models, EXPERIMENT)).toBe('dev 채점 · 시드 ? · ct2-int8');
		expect(jobName(job(4, 'merge', { model_version: 1 }), models, EXPERIMENT)).toBe('LoRA 합치기 · 시드 1');
	});

	it('writes clip progress with a finish estimate until done', () =>
	{
		const now = new Date('2026-12-01T10:00:00');
		expect(jobProgressText({ step: 64, of: 457, eta_s: 120 }, now)).toBe(
			'64 / 457 클립 · 14% · 예상 완료 오전 10:02 · 약 2분 남음',
		);
		expect(jobProgressText({ step: 457, of: 457, eta_s: 0 }, now)).toBe('457 / 457 클립 · 100%');
	});
});
