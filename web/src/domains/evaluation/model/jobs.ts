// 평가 화면에 보여줄 작업(채점 · 합치기 · 변환)을 고르고 이름 · 진행 한 줄을 만드는 규칙이에요.

import { t } from '@/shared/i18n';
import { formatEta } from '@/shared/lib/format';

import type { EvalJob, Experiment, ModelVersion } from './types';

/** 한 번에 보여주는 작업 수예요 (최근 것부터). */
const SHOW = 8;

const SPLIT_NAMES: Record<string, string> = {
	dev: 'dev',
	general: t('일반 체크셋', 'General check set'),
	longform: t('긴 파일', 'Long files'),
	test: t('test (최종)', 'test (final)'),
};

/** 대기 · 진행 중인 작업인지예요. */
export function isActiveJob(job: EvalJob): boolean
{
	return job.status === 'queued' || job.status === 'running';
}

/** 실험의 시드 모델과 그 후손(합친 모델 · CT2 변환)의 모델 버전 id 예요. */
function familyIds(models: readonly ModelVersion[], experiment: Experiment): Set<number>
{
	const seeds = models.filter((model) => model.experiment === experiment.id);
	const ids = new Set(seeds.map((model) => model.id));
	// 모델 목록은 최근 것부터라 자식이 부모보다 먼저 나와요. 거꾸로 훑어 부모를 먼저 넣어요
	for (const model of [...models].reverse())
	{
		if (model.parent !== null && ids.has(model.parent))
		{
			ids.add(model.id);
		}
	}
	return ids;
}

/**
 * 이 실험의 작업이에요: 원본 모델의 같은 평가셋 채점, 이 실험 모델(후손 포함)의 채점 · 합치기 · 변환.
 * 최근 것부터 8개예요.
 */
export function experimentJobs(
	jobs: readonly EvalJob[],
	models: readonly ModelVersion[],
	experiment: Experiment,
): EvalJob[]
{
	const family = familyIds(models, experiment);
	const base = experiment.config.base_model;
	return jobs.filter((job) =>
	{
		const version = job.input.model_version;
		if (version !== undefined)
		{
			return family.has(version);
		}
		return job.input.model === base && job.input.evalset === experiment.evalset;
	}).slice(0, SHOW);
}

/** 작업 이름이에요: "dev 채점 · 원본 openai/whisper-tiny", "일반 체크셋 채점 · 시드 1". */
export function jobName(
	job: EvalJob,
	models: readonly ModelVersion[],
	experiment: Experiment,
): string
{
	const model = models.find((item) => item.id === job.input.model_version);
	const who = model
		? `${t('시드', 'seed')} ${String(model.seed ?? '?')}${model.parent === null ? '' : ` · ${model.kind}`}`
		: `${t('원본', 'original')} ${experiment.config.base_model}`;
	if (job.kind === 'merge')
	{
		return `${t('LoRA 합치기', 'Merge LoRA')} · ${who}`;
	}
	if (job.kind === 'convert')
	{
		return `${t('CT2 변환', 'Convert to CT2')} · ${who}`;
	}
	const split = job.input.split ?? '';
	return `${SPLIT_NAMES[split] ?? split} ${t('채점', 'scoring')} · ${who}`;
}

/** 진행 한 줄이에요: "120 / 457 클립 · 26% · 예상 완료 오후 3:10 · 약 2분 남음". */
export function jobProgressText(progress: NonNullable<EvalJob['progress']>, now: Date = new Date()): string
{
	const { step, of } = progress;
	const percent = of > 0 ? Math.floor((step / of) * 100) : 0;
	const head = `${String(step)} / ${String(of)} ${t('클립', 'clips')} · ${String(percent)}%`;
	return progress.eta_s && step < of ? `${head} · ${formatEta(progress.eta_s, now)}` : head;
}
