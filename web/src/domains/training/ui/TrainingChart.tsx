import { type ReactElement, useMemo } from 'react';

import { LineChart, type LineSpec } from '@/shared/charts';
import { formatPercent } from '@/shared/lib/format';

import { bestEval, series } from '../model/metrics';
import type { Progress } from '../model/types';

/** 손실은 왼쪽 축의 선, dev CER 은 에폭마다 재서 오른쪽 축의 점이에요. */
const SPECS: readonly LineSpec[] = [
	{ name: '학습 손실', kind: 'line', color: '--color-primary', axis: 'left', format: '#.000' },
	{ name: '평가셋 CER (dev)', kind: 'dots', color: '--color-warning', axis: 'right', format: '#.0%' },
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
	const label = `학습 손실 ${lastLoss?.toFixed(3) ?? '[측정 전]'}, `
		+ `가장 낮은 dev CER ${best === undefined ? '[측정 전]' : formatPercent(best)}`;
	return <LineChart specs={SPECS} data={data} maxX={maxStep} label={label} />;
}
