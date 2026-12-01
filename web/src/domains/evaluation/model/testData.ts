// 평가 도메인 테스트가 같이 쓰는 기록 예시예요.

import type { Experiment, ModelVersion, Score } from './types';

export const EXPERIMENT: Experiment = {
	id: 1,
	parent: null,
	changes: [],
	config: { base_model: 'openai/whisper-tiny', method: 'full' },
	dataset: 'data-v2',
	evalset: 'eval-v2',
	rulebook: 'v1',
	seeds: [1, 2],
	runs: [],
	note: '',
	created: '2026-11-26T00:49:16+09:00',
	created_by: null,
};

export function model(id: number, extra: Partial<ModelVersion> = {}): ModelVersion
{
	return { id, run: id, parent: null, kind: 'full', path: `/m/${id}`, experiment: 1, seed: id, language: 'ko', ...extra };
}

export function score(id: number, extra: Partial<Score>): Score
{
	return {
		id,
		job: null,
		model: '',
		model_version: null,
		evalset: 'eval-v2',
		split: 'dev',
		env: '',
		engine: 'transformers',
		cer: 0.1,
		low: 0.08,
		high: 0.12,
		clips: 4,
		...extra,
	};
}
