import { type FormEvent, type ReactElement, useState } from 'react';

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
			<b>{split ? `${split.clips.toLocaleString('ko-KR')}클립` : '…'}</b>
			<span className="muted">{split ? `${hoursText(split.hours * 3600)} · 화자 ${split.speakers}명` : ''}</span>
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
		<Card title="나누기">
			<ChipGroup label="평가셋 비율">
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
			<p className="muted">전체 확정 직접 녹음 길이 중 이만큼을 dev · test 가 반씩 나눠 가져요. 화자를 통째로 넣어요.</p>
			<div className="data-step__numbers">
				<SplitNumber label="학습" split={preview?.train} />
				<SplitNumber label="dev" split={preview?.dev} />
				<SplitNumber label="test" split={preview?.test} />
			</div>
			{error && <Alert>{error}</Alert>}
			<form className="import-page__form" onSubmit={submit}>
				<fieldset className="evalset__general">
					<legend>일반 성능 체크셋 (망각 확인용 공개 데이터)</legend>
					{others.map((source) => (
						<Checkbox
							key={source.id}
							label={`${source.id} · ${source.clips.toLocaleString('ko-KR')}클립`}
							checked={general.includes(source.id)}
							onChange={(event) => toggle(source.id, event.target.checked)}
						/>
					))}
				</fieldset>
				<Field label="평가셋 이름" hint="잠그면 바꿀 수 없어요. 범위를 늘리려면 다음 버전을 새로 만들어요">
					<input
						value={name}
						placeholder={suggested}
						spellCheck={false}
						onChange={(event) => setName(event.target.value)}
					/>
				</Field>
				<Button variant="primary" type="submit" disabled={!preview}>
					평가셋 잠그기 · {name.trim() || suggested}
				</Button>
			</form>
		</Card>
	);
}

/** 자동으로 지키는 규칙이에요. 미리 본 값으로 지금 상태를 같이 보여줘요. */
export function RulesCard({ preview }: { preview: EvalsetPreview | null }): ReactElement
{
	const rules: [string, string][] = [
		['화자 단위로 나눠요', preview ? `dev ${preview.dev.speakers}명 · test ${preview.test.speakers}명 · 학습과 겹치지 않아요` : '…'],
		['직접 녹음(own) · 사람이 확정한 클립만', 'AI 초안(draft) 클립은 빠져요'],
		['TTS · 공개 데이터는 dev · test 에 안 넣어요', '학습 재료나 일반 체크셋으로만 써요'],
		['30분 넘는 녹음은 긴 파일 체크셋으로', preview ? `${preview.longform.audio}개 · dev · test 에서 빠져요` : '…'],
		['만들면 잠가요', '폴더가 읽기 전용이 되고, 데이터셋을 만들 때 이 화자 · 녹음이 자동으로 빠져요'],
		['test 는 평가 화면에서만 열어요', '열 때마다 누가 · 언제 · 어느 모델로 열었는지 남아요'],
	];
	return (
		<Card title="자동으로 지키는 규칙">
			<ul className="data-step__list">
				{rules.map(([rule, state]) => (
					<li key={rule}><Badge tone="success">지켜요</Badge><b>{rule}</b><span className="muted">{state}</span></li>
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
		<Card title="시험 범위">
			<p className="muted">녹음 환경마다 문제가 있어야 그 환경을 채점할 수 있어요. 가져올 때 적은 녹음 환경으로 나눠요.</p>
			<DataTable label="녹음 환경별 클립">
				<thead><tr><th>녹음 환경</th><th className="data-table__num">dev</th><th className="data-table__num">test</th></tr></thead>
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
				<p className="muted">dev 나 test 가 0 인 환경은 그 환경 성능을 제대로 잴 수 없어요. 그 환경 녹음을 더 모아요.</p>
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
		return `${info.evalset} 기준 · 학습 ${Number(info.clips ?? 0).toLocaleString('ko-KR')}클립`;
	}
	const splits: [string, string][] = [['dev', 'dev'], ['test', 'test'], ['general', '일반'], ['longform', '긴 파일']];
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
		<Card title="평가셋 · 데이터셋 버전">
			<ul className="data-step__list">
				{versions.map((version) => (
					<li key={version.id}><span className="mono">{version.id}</span><span className="muted">{versionLine(version)}</span></li>
				))}
			</ul>
			<form className="import-page__form import-page__form--row" onSubmit={submit}>
				<Field label="평가셋">
					<select value={chosen} onChange={(event) => setEvalset(event.target.value)}>
						{evalsets.map(({ id }) => <option key={id} value={id}>{id}</option>)}
					</select>
				</Field>
				<Button type="submit" disabled={!chosen}>학습 데이터셋 {name} 만들기</Button>
			</form>
		</Card>
	);
}
