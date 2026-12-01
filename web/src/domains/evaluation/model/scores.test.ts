import { describe, expect, it } from 'vitest';

import { compare, deployRows, devEnvs, missingEvaluations, openSplits, pair, seedModels } from './scores';
import { EXPERIMENT, model, score } from './testData';

describe('scores', () =>
{
	it('keeps the latest model per seed of one experiment', () =>
	{
		const models = [
			model(3, { seed: 1 }),
			model(2, { seed: 2 }),
			model(1, { seed: 1 }),
			model(9, { experiment: 2 }),
		];
		expect(seedModels(models, 1).map((m) => m.id)).toEqual([3, 2]);
	});

	it('pairs the base model by name and averages seed models', () =>
	{
		const scores = [
			score(5, { model: 'openai/whisper-tiny', cer: 0.2, low: 0.18, high: 0.22 }),
			score(4, { model_version: 1, cer: 0.1 }),
			score(3, { model_version: 2, cer: 0.12 }),
			score(2, { model_version: 1, evalset: 'eval-v1', cer: 0.5 }),
		];
		const result = pair(scores, EXPERIMENT, [model(1), model(2)], 'dev');
		expect(result.base?.cer).toBe(0.2);
		expect(result.mine?.cer).toBeCloseTo(0.11);
		expect(result.mine?.seeds).toEqual([0.1, 0.12]);
		expect(pair(scores, EXPERIMENT, [model(1)], 'general')).toEqual({ base: null, mine: null });
	});

	it('calls a change real only when the ranges do not overlap', () =>
	{
		const before = { cer: 0.2, low: 0.18, high: 0.22, seeds: [0.2] };
		expect(compare(before, { cer: 0.1, low: 0.08, high: 0.12, seeds: [0.1] })).toBe('better');
		expect(compare(before, { cer: 0.3, low: 0.25, high: 0.35, seeds: [0.3] })).toBe('worse');
		expect(compare(before, { cer: 0.19, low: 0.15, high: 0.21, seeds: [0.19] })).toBe('same');
	});

	it('lists evaluations that have not run yet, never test', () =>
	{
		const info = {
			dev: { clips: 4 },
			test: { clips: 2 },
			general: { clips: 0 },
			longform: { clips: 1 },
		};
		const splits = openSplits(info);
		expect(splits).toEqual(['dev', 'longform']);
		const scores = [score(1, { model: 'openai/whisper-tiny' })];
		const missing = missingEvaluations(scores, EXPERIMENT, [model(1)], splits);
		expect(missing).toEqual([
			{ model: 'openai/whisper-tiny', evalset: 'eval-v2', rulebook: 'v1', split: 'longform' },
			{ model: '/m/1', model_version: 1, evalset: 'eval-v2', rulebook: 'v1', split: 'dev' },
			{ model: '/m/1', model_version: 1, evalset: 'eval-v2', rulebook: 'v1', split: 'longform' },
		]);
	});

	it('compares merged and converted models with the trained original', () =>
	{
		const root = model(1);
		const models = [
			root,
			model(2, { run: null, parent: 1, kind: 'merged' }),
			model(3, { run: null, parent: 2, kind: 'ct2-int8' }),
		];
		const scores = [
			score(2, { model_version: 3, cer: 0.11 }),
			score(1, { model_version: 1, cer: 0.1 }),
		];
		const rows = deployRows(root, models, scores);
		expect(rows.map((row) => row.model.kind)).toEqual(['full', 'merged', 'ct2-int8']);
		expect(rows[1]?.score).toBeUndefined();
		expect(rows[2]?.delta).toBeCloseTo(0.01);
		expect(rows[2]?.pass).toBe(false);
	});

	it('lists recording environments of dev scores', () =>
	{
		const scores = [score(1, { env: 'phone' }), score(2, { env: 'meeting' }), score(3, { env: 'phone', split: 'general' })];
		expect(devEnvs(scores, 'eval-v2')).toEqual(['meeting', 'phone']);
	});
});
