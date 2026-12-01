import { describe, expect, it } from 'vitest';

import { CANDIDATES, scoutRequests } from './candidates';
import { converted, convertSource, experimentOf, FORMATS, snippet, trainedModels } from './deploy';
import { EXPERIMENT, model, score } from './testData';

const TARGET = { evalset: 'eval-v2', rulebook: 'v1' };

describe('scout', () =>
{
	it('queues only candidates that are neither scored nor being scored', () =>
	{
		const scores = [
			score(2, { model: 'openai/whisper-small' }),
			score(1, { model: 'openai/whisper-large-v3', evalset: 'eval-v1' }),
		];
		const names = CANDIDATES.filter((c) => c.scout).map((c) => c.name);
		const busy = new Set(['openai/whisper-large-v3-turbo']);
		expect(scoutRequests(scores, names, busy, TARGET)).toEqual([
			{ model: 'openai/whisper-large-v3', split: 'dev', evalset: 'eval-v2', rulebook: 'v1' },
		]);
	});
});

describe('deploy', () =>
{
	const lora = model(1, { kind: 'lora' });
	const merged = model(2, { run: null, parent: 1, kind: 'merged', experiment: null });
	const ct2 = model(3, { run: null, parent: 2, kind: 'ct2-int8', experiment: null });

	it('converts LoRA only after merging', () =>
	{
		expect(convertSource(lora, [lora])).toBeUndefined();
		expect(convertSource(lora, [ct2, merged, lora])).toBe(merged);
		const full = model(4);
		expect(convertSource(full, [full])).toBe(full);
	});

	it('finds the converted model and the experiment through parents', () =>
	{
		const models = [ct2, merged, lora];
		expect(trainedModels(models)).toEqual([lora]);
		expect(converted(merged, models, 'int8')).toBe(ct2);
		expect(converted(merged, models, 'float16')).toBeUndefined();
		expect(experimentOf(ct2, models, [EXPERIMENT])).toBe(EXPERIMENT);
	});

	it('writes loading code for the chosen device', () =>
	{
		const gpu = FORMATS.find((format) => format.quantization === 'float16');
		const code = gpu ? snippet(ct2, gpu) : '';
		expect(code).toContain("'/m/3'");
		expect(code).toContain("device='cuda'");
		expect(code).toContain("compute_type='float16'");
		expect(code).toContain("language='ko'");
		expect(gpu ? snippet({ ...ct2, language: null }, gpu) : '').not.toContain('language=');
	});
});
