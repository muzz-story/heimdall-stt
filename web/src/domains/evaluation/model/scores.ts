// 채점 결과를 모델 · 실험끼리 맞대는 규칙이에요. 화면 · API 와 상관없는 계산만 둬요.

import type { EvaluateRequest, Experiment, ModelVersion, Score, Split } from './types';

/** "원본보다 나빠지지 않았다" 로 보는 한도예요 (0.5%p). 배포 형식 · 일반 성능 · 긴 파일에 써요. */
export const TOLERANCE = 0.005;

/** 시드 여러 개를 평균 낸 점수예요. seeds 는 시드마다의 CER 이에요. */
export interface Measure
{
	cer: number;
	low: number;
	high: number;
	seeds: number[];
}

/** 원본 · 내 모델의 같은 조건 점수 짝이에요. 채점 전이면 null 이에요. */
export interface Pair
{
	base: Measure | null;
	mine: Measure | null;
}

/** 원본(학습 전) 모델은 이름으로, 내 모델은 모델 버전 id 로 찾아요. */
type Target = { version: number } | { name: string };

function matches(score: Score, target: Target): boolean
{
	if ('version' in target)
	{
		return score.model_version === target.version;
	}
	return score.model_version === null && score.model === target.name;
}

function findScore(scores: readonly Score[], target: Target, split: Split, env = ''): Score | undefined
{
	// API 가 최근 것부터 줘서 첫 번째가 가장 최근 채점이에요
	return scores.find((score) =>
		score.split === split && score.env === env && matches(score, target));
}

/** 모델 버전 하나의 가장 최근 dev 전체 점수예요. */
export function devScore(scores: readonly Score[], model: ModelVersion): Score | undefined
{
	return findScore(scores, { version: model.id }, 'dev');
}

/** 학습 전 모델(허깅페이스 이름)의 가장 최근 dev 전체 점수예요. */
export function candidateScore(
	scores: readonly Score[],
	name: string,
	evalset: string,
): Score | undefined
{
	return findScore(scores.filter((score) => score.evalset === evalset), { name }, 'dev');
}

function average(found: readonly Score[]): Measure | null
{
	if (found.length === 0)
	{
		return null;
	}
	const mean = (pick: (score: Score) => number): number =>
		found.reduce((sum, score) => sum + pick(score), 0) / found.length;
	return {
		cer: mean((score) => score.cer),
		low: mean((score) => score.low),
		high: mean((score) => score.high),
		seeds: found.map((score) => score.cer),
	};
}

/** 실험의 시드별 학습 결과 모델이에요 (시드 순, 시드마다 가장 최근 것 하나). */
export function seedModels(models: readonly ModelVersion[], experimentId: number): ModelVersion[]
{
	const bySeed = new Map<number, ModelVersion>();
	for (const model of models)
	{
		const seed = model.seed ?? 0;
		const known = bySeed.get(seed);
		const trained = model.run !== null && model.experiment === experimentId;
		if (trained && (!known || known.id < model.id))
		{
			bySeed.set(seed, model);
		}
	}
	return [...bySeed.values()].sort((a, b) => (a.seed ?? 0) - (b.seed ?? 0));
}

/** 실험의 원본과 시드 모델들을 같은 평가셋 · split · 녹음 환경으로 맞대요. */
export function pair(
	scores: readonly Score[],
	experiment: Experiment,
	mine: readonly ModelVersion[],
	split: Split,
	env = '',
): Pair
{
	const own = scores.filter((score) => score.evalset === experiment.evalset);
	const base = findScore(own, { name: experiment.config.base_model }, split, env);
	const found = mine
		.map((model) => findScore(own, { version: model.id }, split, env))
		.filter((score) => score !== undefined);
	return { base: base ? average([base]) : null, mine: average(found) };
}

export type Verdict = 'better' | 'worse' | 'same';

/** 앞 → 뒤 점수가 좋아졌는지예요. 95% 범위가 겹치면 우연과 구분할 수 없어서 same 이에요. */
export function compare(before: Measure, after: Measure): Verdict
{
	if (after.high < before.low)
	{
		return 'better';
	}
	return after.low > before.high ? 'worse' : 'same';
}

/** 95% 범위의 절반이에요 ("±1.2%p"). */
export function halfWidth(measure: Pick<Measure, 'low' | 'high'>): number
{
	return (measure.high - measure.low) / 2;
}

/** 평가셋에 있는 채점 split 이에요. test 는 잠겨 있어서 빼요. */
export function openSplits(info: Partial<Record<Split, { clips: number }>>): Split[]
{
	const splits: Split[] = ['dev', 'general', 'longform'];
	return splits.filter((split) => (info[split]?.clips ?? 0) > 0);
}

/** 아직 안 한 채점이에요: 원본과 시드 모델마다, 고른 split 마다. */
export function missingEvaluations(
	scores: readonly Score[],
	experiment: Experiment,
	mine: readonly ModelVersion[],
	splits: readonly Split[],
): EvaluateRequest[]
{
	const own = scores.filter((score) => score.evalset === experiment.evalset);
	const common = { evalset: experiment.evalset, rulebook: experiment.rulebook };
	const base = experiment.config.base_model;
	const targets: [Target, Pick<EvaluateRequest, 'model' | 'model_version'>][] = [
		[{ name: base }, { model: base }],
		...mine.map((model): [Target, Pick<EvaluateRequest, 'model' | 'model_version'>] =>
			[{ version: model.id }, { model: model.path, model_version: model.id }]),
	];
	return targets.flatMap(([target, model]) => splits
		.filter((split) => !findScore(own, target, split))
		.map((split) => ({ ...model, ...common, split })));
}

/** 배포 형식 표의 한 줄이에요. delta 는 학습 원본 대비 CER 차이예요. */
export interface DeployRow
{
	model: ModelVersion;
	score: Score | undefined;
	delta: number | null;
	pass: boolean | null;
}

/** 학습 원본과, 그 모델을 합치기 · 변환한 후손들의 dev 점수예요. */
export function deployRows(
	root: ModelVersion,
	models: readonly ModelVersion[],
	scores: readonly Score[],
): DeployRow[]
{
	const family = [root];
	for (let index = 0; index < family.length; index += 1)
	{
		const parent = family[index];
		family.push(...models.filter((model) => model.parent === parent?.id));
	}
	const rootScore = devScore(scores, root);
	return family.map((model) =>
	{
		const score = devScore(scores, model);
		const delta = score && rootScore && model !== root ? score.cer - rootScore.cer : null;
		return { model, score, delta, pass: delta === null ? null : delta <= TOLERANCE };
	});
}

/** dev 점수에 나온 녹음 환경 이름이에요 (가나다 순). */
export function devEnvs(scores: readonly Score[], evalset: string): string[]
{
	const envs = scores
		.filter((score) => score.evalset === evalset && score.split === 'dev' && score.env !== '')
		.map((score) => score.env);
	return [...new Set(envs)].sort();
}
