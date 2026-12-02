// 실험 기록 표의 규칙이에요: 바꾼 것 문구, dev · 일반 점수, 부모 실험과 비교한 판정.

import { t } from '@/shared/i18n';

import { compare, type Measure, pair, seedModels } from './scores';
import type { CheckTone } from './trust';
import type { Change, Experiment, ModelVersion, Score } from './types';

/** 실험 기록 표의 한 줄이에요. */
export interface RecordRow
{
	experiment: Experiment;
	dev: Measure | null;
	general: Measure | null;
	verdict: { label: string; tone: CheckTone };
}

/** 실험 번호를 "exp-001" 처럼 써요 (실험 폴더 이름과 같아요). */
export function experimentName(id: number): string
{
	return `exp-${String(id).padStart(3, '0')}`;
}

function showValue(value: unknown): string
{
	if (value === null || value === undefined)
	{
		return t('없음', 'none');
	}
	return typeof value === 'object' ? JSON.stringify(value) : String(value);
}

/** 설정 차이 하나를 "learning_rate 1e-05 → 5e-05" 처럼 써요. */
export function changeLine(change: Change): string
{
	return `${change.key} ${showValue(change.a)} → ${showValue(change.b)}`;
}

/** 부모 실험과 비교해 바꾼 것이에요. */
export function changeText(experiment: Experiment): string
{
	if (experiment.parent === null)
	{
		return t('처음 실험', 'First experiment');
	}
	if (experiment.changes.length === 0)
	{
		return t('바꾼 것 없음 (같은 설정 다시 실행)', 'No changes (same settings run again)');
	}
	return experiment.changes.map(changeLine).join(' · ');
}

type Scored = Omit<RecordRow, 'verdict'>;

interface VerdictInput
{
	experiment: Experiment;
	dev: Measure | null;
	parent: Scored | undefined;
	best: boolean;
}

function verdict({ experiment, dev, parent, best }: VerdictInput): RecordRow['verdict']
{
	if (experiment.changes.length > 1)
	{
		return { label: t(`바꾼 것 ${experiment.changes.length}개`, `${experiment.changes.length} changes`), tone: 'warning' };
	}
	if (!dev)
	{
		return { label: t('채점 전', 'Not scored'), tone: 'neutral' };
	}
	if (best)
	{
		return { label: t('현재 최고', 'Current best'), tone: 'success' };
	}
	if (!parent)
	{
		return { label: t('기준선', 'Baseline'), tone: 'neutral' };
	}
	if (!parent.dev || parent.experiment.evalset !== experiment.evalset)
	{
		return { label: t('비교 불가', 'Not comparable'), tone: 'neutral' };
	}
	const labels = {
		better: [t('개선', 'Better'), 'success'],
		worse: [t('나빠짐', 'Worse'), 'warning'],
		same: [t('비슷함', 'Similar'), 'neutral'],
	} as const;
	const [label, tone] = labels[compare(parent.dev, dev)];
	return { label, tone };
}

function bestId(rows: readonly Scored[]): number | null
{
	const scored = rows.filter((row) => row.dev !== null);
	// 채점한 실험이 하나뿐이면 "최고" 라고 할 비교 대상이 없어요
	if (scored.length < 2)
	{
		return null;
	}
	const best = scored.reduce((a, b) => ((b.dev?.cer ?? 1) < (a.dev?.cer ?? 1) ? b : a));
	return best.experiment.id;
}

/** 실험마다 dev · 일반 점수(시드 평균)와 판정을 붙여요. 실험은 받은 순서 그대로예요. */
export function recordRows(
	experiments: readonly Experiment[],
	models: readonly ModelVersion[],
	scores: readonly Score[],
): RecordRow[]
{
	const scored = experiments.map((experiment): Scored =>
	{
		const mine = seedModels(models, experiment.id);
		return {
			experiment,
			dev: pair(scores, experiment, mine, 'dev').mine,
			general: pair(scores, experiment, mine, 'general').mine,
		};
	});
	const best = bestId(scored);
	return scored.map((row) =>
	{
		const parent = scored.find((other) => other.experiment.id === row.experiment.parent);
		return { ...row, verdict: verdict({ ...row, parent, best: row.experiment.id === best }) };
	});
}
