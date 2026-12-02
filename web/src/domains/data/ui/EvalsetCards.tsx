import { type FormEvent, type ReactElement, useState } from 'react';

import { t } from '@/shared/i18n';
import { Alert, Badge, Button, Card, ChipGroup, Checkbox, DataTable, Field, ToggleChip } from '@/shared/ui';

import { createDataset, createEvalset } from '../api/pipelineApi';
import type { Step } from '../hooks/useStep';
import { coverage, type EvalsetPreview, nextName, RATIOS, type SplitPreview, type Version } from '../model/pipeline';
import { hoursText, type SourceRow, sourcesOf } from '../model/sources';

export interface Versions
{
	evalsets: Version[];
	datasets: Version[];
	sources: SourceRow[];
}

interface SplitNumberProps
{
	label: string;
	split: SplitPreview | undefined;
}

function SplitNumber({ label, split }: SplitNumberProps): ReactElement
{
	return (
		<span className="data-step__number">
			<span className="muted">{label}</span>
			<b>{split ? t(`${split.clips.toLocaleString()}클립`, `${split.clips.toLocaleString()} clips`) : '…'}</b>
			<span className="muted">
				{split
					? `${hoursText(split.hours * 3600)} · ${t(`화자 ${split.speakers}명`, `${split.speakers} speakers`)}`
					: ''}
			</span>
		</span>
	);
}

interface SplitCardProps
{
	step: Step<Versions>;
	ratio: number;
	onRatio: (ratio: number) => void;
	general: string[];
	onGeneral: (general: string[]) => void;
	preview: EvalsetPreview | null;
	error: string;
}

/** 나누기: 비율 · 일반 체크셋 출처를 고르고, 미리 본 뒤 잠가요. */
export function SplitCard(props: SplitCardProps): ReactElement
{
	const { step, ratio, onRatio, onGeneral, general, preview, error } = props;
	const suggested = nextName(step.data?.evalsets ?? [], 'eval-v');
	const [name, setName] = useState('');
	const others = sourcesOf(step.data?.sources ?? [], false).filter((source) => source.kind !== 'tts');
	const toggle = (id: string, on: boolean): void =>
		onGeneral(on ? [...general, id] : general.filter((other) => other !== id));
	const submit = (event: FormEvent): void =>
	{
		event.preventDefault();
		void step.run(() => createEvalset(name.trim() || suggested, ratio, general)).then((ok) => ok && setName(''));
	};
	return (
		<Card title={t('나누기', 'Split')}>
			<ChipGroup label={t('평가셋 비율', 'Eval set ratio')}>
				{RATIOS.map((value) => (
					<ToggleChip
						key={value}
						pressed={ratio === value}
						onClick={() => onRatio(value)}
					>
						{Math.round(value * 100)}%
					</ToggleChip>
				))}
			</ChipGroup>
			<p className="muted">
				{t(
					'전체 확정 직접 녹음 길이 중 이만큼을 dev · test 가 반씩 나눠 가져요. 화자를 통째로 넣어요.',
					'This share of all confirmed own recordings goes half to dev and half to test, whole speakers at a time.',
				)}
			</p>
			<div className="data-step__numbers">
				<SplitNumber label={t('학습', 'Train')} split={preview?.train} />
				<SplitNumber label="dev" split={preview?.dev} />
				<SplitNumber label="test" split={preview?.test} />
			</div>
			{error && <Alert>{error}</Alert>}
			<form className="import-page__form" onSubmit={submit}>
				<fieldset className="evalset__general">
					<legend>{t('일반 성능 체크셋 (망각 확인용 공개 데이터)', 'General check set (public data to check forgetting)')}</legend>
					{others.map((source) => (
						<Checkbox
							key={source.id}
							label={`${source.id} · ${t(`${source.clips.toLocaleString()}클립`, `${source.clips.toLocaleString()} clips`)}`}
							checked={general.includes(source.id)}
							onChange={(event) => toggle(source.id, event.target.checked)}
						/>
					))}
				</fieldset>
				<Field
					label={t('평가셋 이름', 'Eval set name')}
					hint={t(
						'잠그면 바꿀 수 없어요. 범위를 늘리려면 다음 버전을 새로 만들어요',
						'Locked sets can\'t change. To widen it, make the next version',
					)}
				>
					<input
						value={name}
						placeholder={suggested}
						spellCheck={false}
						onChange={(event) => setName(event.target.value)}
					/>
				</Field>
				<Button variant="primary" type="submit" disabled={!preview}>
					{t('평가셋 잠그기', 'Lock eval set')} · {name.trim() || suggested}
				</Button>
			</form>
		</Card>
	);
}

/** 자동으로 지키는 규칙이에요. 미리 본 값으로 지금 상태를 같이 보여줘요. */
export function RulesCard({ preview }: { preview: EvalsetPreview | null }): ReactElement
{
	const rules: [string, string][] = [
		[
			t('화자 단위로 나눠요', 'Split by speaker'),
			preview
				? t(
					`dev ${preview.dev.speakers}명 · test ${preview.test.speakers}명 · 학습과 겹치지 않아요`,
					`dev ${preview.dev.speakers} · test ${preview.test.speakers} speakers · none shared with training`,
				)
				: '…',
		],
		[t('직접 녹음(own) · 사람이 확정한 클립만', 'Own recordings confirmed by people only'), t('AI 초안(draft) 클립은 빠져요', 'AI draft clips are left out')],
		[t('TTS · 공개 데이터는 dev · test 에 안 넣어요', 'No TTS or public data in dev or test'), t('학습 재료나 일반 체크셋으로만 써요', 'Only for training or the general check set')],
		[
			t('30분 넘는 녹음은 긴 파일 체크셋으로', 'Recordings over 30 minutes go to the long-file check set'),
			preview ? t(`${preview.longform.audio}개 · dev · test 에서 빠져요`, `${preview.longform.audio} · left out of dev and test`) : '…',
		],
		[
			t('만들면 잠가요', 'Locked once made'),
			t(
				'폴더가 읽기 전용이 되고, 데이터셋을 만들 때 이 화자 · 녹음이 자동으로 빠져요',
				'The folder becomes read-only, and its speakers and recordings are left out of datasets automatically',
			),
		],
		[
			t('test 는 평가 화면에서만 열어요', 'Test opens only from the evaluation screen'),
			t('열 때마다 누가 · 언제 · 어느 모델로 열었는지 남아요', 'Every opening records who, when and with which model'),
		],
	];
	return (
		<Card title={t('자동으로 지키는 규칙', 'Rules kept automatically')}>
			<ul className="data-step__list">
				{rules.map(([rule, state]) => (
					<li key={rule}>
						<Badge tone="success">{t('지켜요', 'Kept')}</Badge><b>{rule}</b><span className="muted">{state}</span>
					</li>
				))}
			</ul>
		</Card>
	);
}

/** 시험 범위: 녹음 환경마다 dev · test 클립이 있어야 그 환경을 채점할 수 있어요. */
export function CoverageCard({ preview }: { preview: EvalsetPreview | null }): ReactElement
{
	const rows = preview ? coverage(preview) : [];
	return (
		<Card title={t('시험 범위', 'Exam coverage')}>
			<p className="muted">
				{t(
					'녹음 환경마다 문제가 있어야 그 환경을 채점할 수 있어요. 가져올 때 적은 녹음 환경으로 나눠요.',
					'A setting can be scored only if it has clips. Grouped by the recording setting given on import.',
				)}
			</p>
			<DataTable label={t('녹음 환경별 클립', 'Clips per recording setting')}>
				<thead>
					<tr>
						<th>{t('녹음 환경', 'Setting')}</th>
						<th className="data-table__num">dev</th>
						<th className="data-table__num">test</th>
					</tr>
				</thead>
				<tbody>
					{rows.map((row) => (
						<tr key={row.env}>
							<td>{row.env}</td>
							<td className="data-table__num">{row.dev}</td>
							<td className="data-table__num">{row.test}</td>
						</tr>
					))}
				</tbody>
			</DataTable>
			{rows.some((row) => !row.dev || !row.test) && (
				<p className="muted">
					{t(
						'dev 나 test 가 0 인 환경은 그 환경 성능을 제대로 잴 수 없어요. 그 환경 녹음을 더 모아요.',
						'A setting with 0 in dev or test can\'t be measured properly. Collect more recordings of it.',
					)}
				</p>
			)}
		</Card>
	);
}

/** info.json 의 split 클립 수예요. 그 split 이 없으면 0 이에요. */
function clipsOf(info: Record<string, unknown>, split: string): number
{
	const part = info[split];
	return typeof part === 'object' && part !== null && 'clips' in part ? Number(part.clips) : 0;
}

function versionLine({ info }: Version): string
{
	if (typeof info.evalset === 'string')
	{
		const clips = Number(info.clips ?? 0).toLocaleString();
		return t(`${info.evalset} 기준 · 학습 ${clips}클립`, `for ${info.evalset} · ${clips} training clips`);
	}
	const splits: [string, string][] = [
		['dev', 'dev'], ['test', 'test'], ['general', t('일반', 'general')], ['longform', t('긴 파일', 'long files')],
	];
	return splits.map(([split, label]) => `${label} ${clipsOf(info, split)}`).join(' · ');
}

/** 데이터셋 만들기: 고른 평가셋의 화자 · 녹음을 뺀 확정 클립으로 학습 데이터 버전을 잠가요. */
export function DatasetCard({ step }: { step: Step<Versions> }): ReactElement
{
	const evalsets = step.data?.evalsets ?? [];
	const [evalset, setEvalset] = useState('');
	const chosen = evalset || evalsets.at(-1)?.id || '';
	const name = nextName(step.data?.datasets ?? [], 'data-v');
	const versions = [...evalsets, ...(step.data?.datasets ?? [])];
	const submit = (event: FormEvent): void =>
	{
		event.preventDefault();
		void step.run(() => createDataset(name, chosen));
	};
	return (
		<Card title={t('평가셋 · 데이터셋 버전', 'Eval set · dataset versions')}>
			<ul className="data-step__list">
				{versions.map((version) => (
					<li key={version.id}><span className="mono">{version.id}</span><span className="muted">{versionLine(version)}</span></li>
				))}
			</ul>
			<form className="import-page__form import-page__form--row" onSubmit={submit}>
				<Field label={t('평가셋', 'Eval set')}>
					<select value={chosen} onChange={(event) => setEvalset(event.target.value)}>
						{evalsets.map(({ id }) => <option key={id} value={id}>{id}</option>)}
					</select>
				</Field>
				<Button type="submit" disabled={!chosen}>{t(`학습 데이터셋 ${name} 만들기`, `Make training dataset ${name}`)}</Button>
			</form>
		</Card>
	);
}
