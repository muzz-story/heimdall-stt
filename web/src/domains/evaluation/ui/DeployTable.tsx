import type { ReactElement } from 'react';

import { formatDelta, formatPercent } from '@/shared/lib/format';
import { Badge, DataTable } from '@/shared/ui';

import { type DeployRow, deployRows } from '../model/scores';
import type { ModelVersion, Score } from '../model/types';

const KIND_LABELS: Record<string, string> = {
	full: '학습 원본 · 전체 학습',
	decoder: '학습 원본 · 디코더만',
	lora: '학습 원본 · LoRA',
	merged: 'LoRA 를 합친 모델',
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
	return pass ? <Badge tone="success">통과</Badge> : <Badge tone="warning">나빠짐</Badge>;
}

function Row({ row, root }: { row: DeployRow; root: boolean }): ReactElement
{
	return (
		<tr>
			<td><b>{kindLabel(row.model.kind)}</b></td>
			<td>{engineLabel(row)}</td>
			<td className="data-table__num">{row.score ? formatPercent(row.score.cer) : '[측정 후 표시]'}</td>
			<td className="data-table__num">{root ? '기준' : row.delta !== null && formatDelta(row.delta)}</td>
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
		<DataTable label="배포 형식별 dev CER">
			<thead>
				<tr>
					<th>형식</th>
					<th>엔진</th>
					<th className="data-table__num">CER</th>
					<th className="data-table__num">차이</th>
					<th className="data-table__num">판정</th>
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
