import type { ReactElement } from 'react';

import { t } from '@/shared/i18n';
import { formatDelta, formatPercent } from '@/shared/lib/format';
import { Badge, DataTable } from '@/shared/ui';

import { type DeployRow, deployRows } from '../model/scores';
import type { ModelVersion, Score } from '../model/types';

const KIND_LABELS: Record<string, string> = {
	full: t('학습 원본 · 전체 학습', 'Trained original · full'),
	decoder: t('학습 원본 · 디코더만', 'Trained original · decoder only'),
	lora: t('학습 원본 · LoRA', 'Trained original · LoRA'),
	merged: t('LoRA 를 합친 모델', 'LoRA merged model'),
};

/** 모델 버전 종류를 사람 말로 바꿔요. */
export function kindLabel(kind: string): string
{
	return KIND_LABELS[kind] ?? (kind.startsWith('ct2-') ? `CT2 · ${kind.slice(4)}` : kind);
}

function engineLabel(row: DeployRow): string
{
	const engine = row.score?.engine ?? (row.model.kind.startsWith('ct2-') ? 'ct2' : 'transformers');
	return engine === 'ct2' ? 'faster-whisper' : 'Transformers';
}

function Verdict({ pass }: { pass: boolean | null }): ReactElement | null
{
	if (pass === null)
	{
		return null;
	}
	return pass ? <Badge tone="success">{t('통과', 'Pass')}</Badge> : <Badge tone="warning">{t('나빠짐', 'Worse')}</Badge>;
}

function Row({ row, root }: { row: DeployRow; root: boolean }): ReactElement
{
	return (
		<tr>
			<td><b>{kindLabel(row.model.kind)}</b></td>
			<td>{engineLabel(row)}</td>
			<td className="data-table__num">{row.score ? formatPercent(row.score.cer) : t('[측정 후 표시]', '[shown once measured]')}</td>
			<td className="data-table__num">{root ? t('기준', 'Baseline') : row.delta !== null && formatDelta(row.delta)}</td>
			<td className="data-table__num"><Verdict pass={row.pass} /></td>
		</tr>
	);
}

export interface DeployTableProps
{
	root: ModelVersion;
	models: readonly ModelVersion[];
	scores: readonly Score[];
}

/** 학습 원본과 합치기 · 변환한 후손의 dev CER 표예요. 차이는 학습 원본 대비예요. */
export function DeployTable({ root, models, scores }: DeployTableProps): ReactElement
{
	return (
		<DataTable label={t('배포 형식별 dev CER', 'Dev CER by deploy format')}>
			<thead>
				<tr>
					<th>{t('형식', 'Format')}</th>
					<th>{t('엔진', 'Engine')}</th>
					<th className="data-table__num">CER</th>
					<th className="data-table__num">{t('차이', 'Difference')}</th>
					<th className="data-table__num">{t('판정', 'Verdict')}</th>
				</tr>
			</thead>
			<tbody>
				{deployRows(root, models, scores).map((row) => (
					<Row key={row.model.id} row={row} root={row.model === root} />
				))}
			</tbody>
		</DataTable>
	);
}
