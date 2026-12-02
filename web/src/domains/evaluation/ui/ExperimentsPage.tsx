import './ExperimentsPage.css';

import { type ReactElement, useEffect, useState } from 'react';

import { t } from '@/shared/i18n';
import { errorText } from '@/shared/api/http';
import { formatPercent, formatPoints } from '@/shared/lib/format';
import { Alert, Badge, Card, Checkbox, DataTable, PageHeader, TechNote, TechNoteGrid } from '@/shared/ui';

import { fetchDiff } from '../api/evalApi';
import { useEvalData } from '../hooks/useEvalData';
import { changeLine, changeText, experimentName, type RecordRow, recordRows } from '../model/records';
import { halfWidth, type Measure } from '../model/scores';
import type { Change, Experiment } from '../model/types';

function cerText(measure: Measure | null): string
{
	if (!measure)
	{
		return '—';
	}
	const range = measure.seeds.length > 1 ? ` ±${formatPoints(halfWidth(measure))}` : '';
	return `${formatPercent(measure.cer)}${range}`;
}

function seedText(experiment: Experiment): string
{
	const done = experiment.runs.filter((run) => run.status === 'done').length;
	return `${done}/${experiment.seeds.length}`;
}

interface RecordTableProps
{
	rows: readonly RecordRow[];
	picked: readonly number[];
	onPick: (id: number) => void;
}

function RecordTable({ rows, picked, onPick }: RecordTableProps): ReactElement
{
	return (
		<DataTable label={t('실험 기록', 'Experiments')}>
			<thead>
				<tr>
					<th><span className="sr-only">{t('비교할 실험 고르기', 'Pick experiments to compare')}</span></th>
					<th>{t('실험', 'Experiment')}</th>
					<th>{t('만든 사람', 'Author')}</th>
					<th>{t('바꾼 것', 'Changes')}</th>
					<th>{t('데이터', 'Data')}</th>
					<th>{t('평가셋 · 규칙', 'Eval set · rules')}</th>
					<th>{t('시드', 'Seeds')}</th>
					<th className="data-table__num">dev CER</th>
					<th className="data-table__num">{t('일반 체크', 'General check')}</th>
					<th>{t('판정', 'Verdict')}</th>
				</tr>
			</thead>
			<tbody>
				{rows.map(({ experiment, dev, general, verdict }) => (
					<tr key={experiment.id} className={picked.includes(experiment.id) ? 'experiments__picked' : ''}>
						<td>
							<Checkbox
								label={<span className="sr-only">{t(`${experimentName(experiment.id)} 비교에 넣기`, `Add ${experimentName(experiment.id)} to compare`)}</span>}
								checked={picked.includes(experiment.id)}
								onChange={() => onPick(experiment.id)}
							/>
						</td>
						<td className="mono"><a href={`#/evaluate/${experiment.id}`}>{experimentName(experiment.id)}</a></td>
						<td>{experiment.created_by ?? '—'}</td>
						<td className="experiments__change">{changeText(experiment)}</td>
						<td className="data-table__mono">{experiment.dataset}</td>
						<td className="data-table__mono">{experiment.evalset} · {experiment.rulebook}</td>
						<td className="data-table__mono">{seedText(experiment)}</td>
						<td className="data-table__num">{cerText(dev)}</td>
						<td className="data-table__num">{cerText(general)}</td>
						<td><Badge tone={verdict.tone}>{verdict.label}</Badge></td>
					</tr>
				))}
			</tbody>
		</DataTable>
	);
}

/** 두 실험의 설정 차이를 읽어요. 고른 실험이 바뀌면 다시 읽어요. */
interface Diff
{
	changes: Change[] | null;
	error: string;
}

function useDiff(a: number | undefined, b: number | undefined): Diff
{
	const [state, setState] = useState<Diff & { key: string }>({ key: '', changes: null, error: '' });
	const key = `${a}-${b}`;
	useEffect(() =>
	{
		let alive = true;
		if (a !== undefined && b !== undefined)
		{
			fetchDiff(a, b)
				.then((changes) => alive && setState({ key, changes, error: '' }))
				.catch((e: unknown) =>
					alive && setState({ key, changes: null, error: errorText(e) }));
		}
		return () =>
		{
			alive = false;
		};
	}, [a, b, key]);
	return state.key === key ? state : { changes: null, error: '' };
}

function diffLead(count: number): string
{
	if (count === 0)
	{
		return t('설정이 같아요. 시드 · 데이터 내용만 다를 수 있어요', 'Same settings. Only seeds or data contents may differ');
	}
	if (count === 1)
	{
		return t('바뀐 설정이 1개라서 차이를 그 설정 덕분이라고 볼 수 있어요', 'One setting changed, so the difference can be credited to it');
	}
	return t(
		`바뀐 설정이 ${count}개라서 무엇 덕분인지 알 수 없어요. 한 번에 하나만 바꿔요`,
		`${count} settings changed, so you can't tell which helped. Change one at a time`,
	);
}

function CompareCard({ a, b }: { a: RecordRow | undefined; b: RecordRow | undefined }): ReactElement
{
	const { changes, error } = useDiff(a?.experiment.id, b?.experiment.id);
	if (!a || !b)
	{
		return (
			<Card title={t('두 실험 비교', 'Compare two')} className="experiments__side">
				<p className="muted">
					{t('표에서 실험 두 개를 고르면 설정 차이와 점수를 나란히 보여줘요.', 'Pick two experiments in the table to see setting differences and scores side by side.')}
				</p>
			</Card>
		);
	}
	const title = `${experimentName(a.experiment.id)} vs ${experimentName(b.experiment.id)}`;
	return (
		<Card title={title} className="experiments__side">
			{error && <Alert>{error}</Alert>}
			{changes && <p className="experiments__lead">{diffLead(changes.length)}</p>}
			<dl className="experiments__diff">
				{changes?.map((change) => (
					<div key={change.key}>
						<dt>{change.key}</dt>
						<dd className="mono">{changeLine(change).slice(change.key.length + 1)}</dd>
					</div>
				))}
				<div><dt>{t('dev 전체', 'dev overall')}</dt><dd className="mono">{cerText(a.dev)} → {cerText(b.dev)}</dd></div>
				<div><dt>{t('일반 체크', 'General check')}</dt><dd className="mono">{cerText(a.general)} → {cerText(b.general)}</dd></div>
			</dl>
		</Card>
	);
}

function RecipeCard({ row }: { row: RecordRow | undefined }): ReactElement | null
{
	if (!row)
	{
		return null;
	}
	const { experiment } = row;
	const parts = [
		'config.yaml',
		`${t('데이터셋', 'dataset')} ${experiment.dataset}`,
		`${t('평가셋', 'eval set')} ${experiment.evalset}`,
		`${t('규칙서', 'rulebook')} ${experiment.rulebook}`,
		'env.lock',
		`${t('시드', 'seeds')} ${experiment.seeds.join(' · ')}`,
	];
	return (
		<Card title={t(`${experimentName(experiment.id)} 에 남은 것`, `What ${experimentName(experiment.id)} keeps`)} className="experiments__side">
			<p className="experiments__lead">{t('이것만 있으면 한 달 뒤에도 똑같이 다시 만들 수 있어요', 'With just these, it can be rebuilt exactly a month later')}</p>
			<ul className="experiments__recipe">
				{parts.map((part) => <li key={part} className="mono">{part}</li>)}
			</ul>
			{experiment.note && <p>{experiment.note}</p>}
			<a href={`#/train/new/${experiment.id}`}>{t('이 설정으로 새 실험 (하나만 바꾸기)', 'New experiment from these settings (change one thing)')}</a>
		</Card>
	);
}

/** 실험 기록: 실험마다 바꾼 것 · 데이터 · 평가셋 · 시드 · 점수 · 판정을 보고, 두 실험을 비교해요. */
export function ExperimentsPage(): ReactElement
{
	const data = useEvalData();
	const [picked, setPicked] = useState<number[]>([]);
	const rows = recordRows(data.experiments, data.models, data.scores);
	// 두 개까지만 골라요. 세 번째를 고르면 가장 먼저 고른 것을 빼요
	const pick = (id: number): void => setPicked((now) =>
		(now.includes(id) ? now.filter((other) => other !== id) : [...now, id].slice(-2)));
	const [first, second] = [...picked]
		.sort((x, y) => x - y)
		.map((id) => rows.find((row) => row.experiment.id === id));
	return (
		<div className="experiments">
			<PageHeader step={t('연구 노트', 'Research notes')} title={t('실험 기록', 'Experiments')}>
				{t(
					'학습할 때마다 데이터 · 설정 · 점수가 자동으로 남아요. 점수는 dev 기준 시드 평균이에요.',
					'Every training run records its data, settings and scores. Scores are dev seed means.',
				)}
			</PageHeader>
			{data.error && <Alert>{data.error}</Alert>}
			<Card label={t('실험 목록', 'Experiment list')}>
				{rows.length > 0
					? <RecordTable rows={rows} picked={picked} onPick={pick} />
					: <p className="muted">{data.loaded ? t('아직 실험이 없어요.', 'No experiments yet.') : t('불러오는 중…', 'Loading…')}</p>}
			</Card>
			<div className="experiments__row">
				<CompareCard a={first} b={second} />
				<RecipeCard row={second ?? first ?? rows[0]} />
			</div>
			<TechNoteGrid>
				<TechNote title={t('왜 한 번에 하나만 바꿔?', 'Why change one thing at a time?')}>
					{t(
						<p>여러 개를 같이 바꾸면 좋아져도 <b>무엇 덕분인지</b> 알 수 없어요. 다음 실험에서 무엇을 남길지도 못 정해요.</p>,
						<p>Change several things at once and even if it improves you
							can't tell <b>what helped</b>, or what to keep next.</p>,
					)}
					<p>{t('그래서 바꾼 것이 2개 이상이면 판정 칸에 주황색으로 표시해요.', 'So two or more changes are marked orange in the verdict column.')}</p>
				</TechNote>
				<TechNote title={t('시드가 뭐고 왜 3번 돌려?', 'What is a seed, and why run 3?')}>
					{t(
						<p>시드는 학습 순서 · 초기값을 정하는 <b>랜덤 번호</b>예요. 같은 설정이어도 시드에 따라 점수가 조금씩 달라요.</p>,
						<p>A seed is the <b>random number</b> that sets training order and initial
							values. Scores vary a little by seed even with the same settings.</p>,
					)}
					<p>{t('3번 돌려 평균과 범위를 보면 차이가 실력인지 운인지 구분할 수 있어요.', 'Three runs with mean and range tell skill apart from luck.')}</p>
				</TechNote>
				<TechNote title={t('판정은 어떻게 정해?', 'How is the verdict decided?')}>
					{t(
						<p>부모 실험과 dev 점수의 <b>95% 범위가 겹치지 않을 때만</b> 개선 · 나빠짐이라고 해요. 겹치면 비슷함이에요.</p>,
						<p>Better or worse only when the <b>95% ranges of the dev scores
							don't overlap</b> with the parent. Overlap means similar.</p>,
					)}
					<p>{t('평가셋이 다른 실험끼리는 점수를 비교하지 않아요.', 'Experiments with different eval sets are never compared.')}</p>
				</TechNote>
			</TechNoteGrid>
		</div>
	);
}
