import './EnvBars.css';

import type { ReactElement } from 'react';

import { t } from '@/shared/i18n';
import { formatPercent, formatPoints } from '@/shared/lib/format';
import { Card } from '@/shared/ui';

import { halfWidth, type Measure, type Pair } from '../model/scores';

/** 막대 한 묶음 (전체 또는 녹음 환경 하나). */
export interface EnvRow
{
	label: string;
	pair: Pair;
}

function Bar({ measure, top, kind }: { measure: Measure | null; top: number; kind: 'base' | 'mine' }): ReactElement
{
	const width = measure ? `${(measure.cer / top) * 100}%` : '0';
	return <span className={`env-bars__bar env-bars__bar--${kind}`} style={{ width }} />;
}

function Numbers({ pair }: { pair: Pair }): ReactElement
{
	const { base, mine } = pair;
	return (
		<span className="env-bars__numbers mono">
			<span className="muted">{base ? formatPercent(base.cer) : '—'}</span>
			{' → '}
			<b>{mine ? formatPercent(mine.cer) : t('[측정 후 표시]', '[shown once measured]')}</b>
			{mine && <span className="muted"> ±{formatPoints(halfWidth(mine))}</span>}
		</span>
	);
}

function Legend({ baseName }: { baseName: string }): ReactElement
{
	return (
		<span className="env-bars__legend">
			<span>
				<span className="env-bars__swatch env-bars__bar--base" />{t('원본', 'Original')} <span className="mono">{baseName}</span>
			</span>
			<span><span className="env-bars__swatch env-bars__bar--mine" />{t('내 모델', 'Your model')}</span>
		</span>
	);
}

interface EnvBarsProps
{
	rows: readonly EnvRow[];
	baseName: string;
}

/** 전체와 녹음 환경별 dev CER 막대예요. 원본(회색)과 내 모델(파랑)을 나란히 놓아요. */
export function EnvBars({ rows, baseName }: EnvBarsProps): ReactElement
{
	const values = rows.flatMap(({ pair }) => [pair.base?.cer ?? 0, pair.mine?.cer ?? 0]);
	// 가장 큰 값이 막대 끝에 닿지 않게 20% 여유를 둬요
	const top = Math.max(...values, 0.01) * 1.2;
	return (
		<Card title={t('항목별 CER · 낮을수록 좋아요', 'CER per item · lower is better')} aside={<Legend baseName={baseName} />}>
			<ul className="env-bars">
				{rows.map(({ label, pair }) => (
					<li key={label} className="env-bars__row">
						<span className="env-bars__label">{label}</span>
						<span className="env-bars__bars" aria-hidden="true">
							<Bar measure={pair.base} top={top} kind="base" />
							<Bar measure={pair.mine} top={top} kind="mine" />
						</span>
						<Numbers pair={pair} />
					</li>
				))}
			</ul>
			{rows.length === 1 && (
				<p className="muted env-bars__note">
					{t(
						'dev 클립의 녹음 환경(env)이 두 가지 이상이면 환경별로도 나눠 보여요.',
						'When dev clips have two or more recording settings (env), scores are also shown per setting.',
					)}
				</p>
			)}
		</Card>
	);
}
