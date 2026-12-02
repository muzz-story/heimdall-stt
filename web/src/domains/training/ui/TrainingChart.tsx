import { type ReactElement, useMemo } from 'react';

import { t } from '@/shared/i18n';
import { LineChart, type LineSpec } from '@/shared/charts';
import { formatPercent } from '@/shared/lib/format';

import { bestEval, series } from '../model/metrics';
import type { Progress } from '../model/types';

/** 손실은 왼쪽 축의 선, dev CER 은 에폭마다 재서 오른쪽 축의 점이에요. */
const SPECS: readonly LineSpec[] = [
	{ name: t('학습 손실', 'Training loss'), kind: 'line', color: '--color-primary', axis: 'left', format: '#.000' },
	{ name: t('평가셋 CER (dev)', 'Eval CER (dev)'), kind: 'dots', color: '--color-warning', axis: 'right', format: '#.0%' },
];

interface TrainingChartProps
{
	rows: Progress[];
	/** x 축 끝: 전체 스텝 수. */
	maxStep: number;
}

/** 학습 손실과 dev CER 을 스텝에 따라 한 그래프에 그려요. */
export function TrainingChart({ rows, maxStep }: TrainingChartProps): ReactElement
{
	const data = useMemo(() => [series(rows, 'loss'), series(rows, 'eval_cer')], [rows]);
	const lastLoss = data[0]?.at(-1)?.y;
	const best = bestEval(rows)?.eval_cer;
	const none = t('[측정 전]', '[not measured]');
	const label = `${t('학습 손실', 'training loss')} ${lastLoss?.toFixed(3) ?? none}, `
		+ `${t('가장 낮은 dev CER', 'lowest dev CER')} ${best === undefined ? none : formatPercent(best)}`;
	return <LineChart specs={SPECS} data={data} maxX={maxStep} label={label} />;
}
