import './NewExperimentPage.css';

import { type ReactElement, useState } from 'react';

import { CANDIDATES } from '@/domains/evaluation';
import { t } from '@/shared/i18n';
import { errorText } from '@/shared/api/http';
import { Alert, Badge, Button, Card, Checkbox, Field, PageHeader } from '@/shared/ui';

import { createAndTrain, createExperiment, type NewExperiment } from '../api/jobApi';
import { type NewExperimentData, useNewExperimentData } from '../hooks/useNewExperimentData';
import { type Draft, draftChanges, initialDraft } from '../model/draft';
import type { DatasetVersion } from '../model/types';
import {
	applyPreset,
	type AugmentKey,
	augmentOn,
	type Fit,
	PRESETS,
	runsHere,
	settingChips,
	toggleAugment,
} from '../model/presets';

const AUGMENTS: [AugmentKey, string, string][] = [
	['spec_augment', 'SpecAugment', t('소리 일부를 가려서 학습', 'masks parts of the sound while training')],
	['speed', t('말 빠르기', 'Speed'), t('0.9~1.1배로 랜덤 변경', 'random 0.9–1.1×')],
	['noise', t('잡음 섞기', 'Noise mix'), t('데이터 폴더 noise/ 의 wav 를 작게 섞어요', 'mixes in quiet wav from the data folder\'s noise/')],
	['phone', t('전화 음질 흉내', 'Phone quality'), t('클립 20% 를 8kHz 전화 음질로', '20% of clips at 8 kHz phone quality')],
];

function datasetHint({ info }: DatasetVersion): string
{
	return t(
		`평가셋 ${info.evalset} 와 짝 · ${info.clips}클립 · ${info.hours}시간`,
		`pairs with eval set ${info.evalset} · ${info.clips} clips · ${info.hours} h`,
	);
}

function experimentName(id: number): string
{
	return `exp-${String(id).padStart(3, '0')}`;
}

function fitOf(base: string): Fit
{
	return CANDIDATES.find((candidate) => candidate.name === base)?.fit ?? 'partial';
}

interface PartProps
{
	draft: Draft;
	onChange: (next: Partial<Draft>) => void;
}

function PresetCards({ draft, onChange }: PartProps): ReactElement
{
	const fit = fitOf(draft.base);
	return (
		<div className="new-experiment__presets" role="group" aria-label={t('학습 프리셋', 'Training presets')}>
			{PRESETS.map((preset) =>
			{
				const here = runsHere(fit, preset.method);
				const on = draft.settings.method === preset.method;
				return (
					<button
						key={preset.method}
						type="button"
						className={`new-experiment__preset${on ? ' new-experiment__preset--on' : ''}`}
						aria-pressed={on}
						onClick={() => onChange({ settings: applyPreset(draft.settings, preset) })}
					>
						<span className="new-experiment__preset-name">
							{preset.name} {preset.recommended && <Badge tone="primary">{t('추천', 'Recommended')}</Badge>}
						</span>
						<span>{preset.what}</span>
						<span className="muted">{preset.gain}</span>
						<span className={here ? 'muted' : 'new-experiment__warn'}>
							{here ? preset.memory : t('이 PC 에서는 못 해요 · 클라우드 패키지로 학습해요', 'Not on this PC · train with a cloud package')}
						</span>
					</button>
				);
			})}
		</div>
	);
}

interface DataProps extends PartProps
{
	data: NewExperimentData;
}

function pick(onChange: PartProps['onChange'], key: 'base' | 'dataset' | 'rulebook' | 'note')
{
	return (e: { target: { value: string } }): void => onChange({ [key]: e.target.value });
}

function VersionFields({ draft, onChange, data }: DataProps): ReactElement
{
	const dataset = data.datasets.find((item) => item.id === draft.dataset);
	return (
		<div className="new-experiment__grid">
			<Field label={t('베이스 모델', 'Base model')} hint={t('6단계 모델 선택의 후보예요', 'Candidates from step 6')}>
				<select value={draft.base} onChange={pick(onChange, 'base')}>
					{CANDIDATES.map(({ name }) => <option key={name}>{name}</option>)}
				</select>
			</Field>
			<Field
				label={t('학습 데이터셋', 'Training dataset')}
				hint={dataset && datasetHint(dataset)}
			>
				<select value={draft.dataset} onChange={pick(onChange, 'dataset')}>
					{data.datasets.map((item) => <option key={item.id}>{item.id}</option>)}
				</select>
			</Field>
			<Field label={t('전사 규칙서', 'Transcription rulebook')}>
				<select value={draft.rulebook} onChange={pick(onChange, 'rulebook')}>
					{data.rulebooks.map((id) => <option key={id}>{id}</option>)}
				</select>
			</Field>
		</div>
	);
}

function AugmentFields({ draft, onChange }: PartProps): ReactElement
{
	const { augment } = draft.settings;
	const toggle = (key: AugmentKey, on: boolean): void =>
		onChange({ settings: { ...draft.settings, augment: toggleAugment(augment, key, on) } });
	return (
		<Card
			title={t('데이터 증강', 'Data augmentation')}
			aside={<span className="muted">{t('학습할 때만 소리를 바꿔요 · 평가셋엔 안 써요', 'Changes sound only while training · never on eval sets')}</span>}
		>
			<div className="new-experiment__augments">
				{AUGMENTS.map(([key, name, desc]) => (
					<Checkbox
						key={key}
						label={<><b>{name}</b> <span className="muted">· {desc}</span></>}
						checked={augmentOn(augment, key)}
						onChange={(e) => toggle(key, e.target.checked)}
					/>
				))}
			</div>
		</Card>
	);
}

function changeHint(changes: string[]): string
{
	if (changes.length === 0)
	{
		return t('부모와 같은 설정이에요. 시드만 달라져요', 'Same settings as the parent. Only the seed changes');
	}
	const count = t(`바꾼 것 ${changes.length}개: ${changes.join(', ')}`, `${changes.length} changed: ${changes.join(', ')}`);
	return changes.length === 1
		? `${count} · ${t('비교하기 좋아요', 'easy to compare')}`
		: `${count} · ${t('한 번에 하나만 바꾸는 게 좋아요', 'better to change one thing at a time')}`;
}

function RecordFields({ draft, onChange, data }: DataProps): ReactElement
{
	const changes = draftChanges(draft, data.experiments);
	return (
		<Card title={t('실험 설정', 'Experiment settings')} aside={<span className="muted">{t('실험 기록에 자동 저장', 'Saved to experiments automatically')}</span>}>
			<div className="new-experiment__grid">
				<Field
					label={t('비교할 부모 실험', 'Parent to compare with')}
					hint={draft.parent === null ? t('처음 실험이에요', 'First experiment') : changeHint(changes)}
				>
					<select
						value={draft.parent ?? ''}
						onChange={(e) => onChange({ parent: Number(e.target.value) || null })}
					>
						<option value="">{t('없음 (처음 실험)', 'None (first experiment)')}</option>
						{data.experiments.map((item) => (
							<option key={item.id} value={item.id}>{experimentName(item.id)}</option>
						))}
					</select>
				</Field>
				<Field
					label={t('반복 실행 (랜덤 시드)', 'Repeats (random seeds)')}
					hint={t('3회는 시간이 3배 걸려요 · 중요한 비교에만', '3 runs take 3× the time · for important comparisons')}
				>
					<select
						value={draft.seeds.length}
						onChange={(e) => onChange({ seeds: e.target.value === '3' ? [1, 2, 3] : [1] })}
					>
						<option value={1}>{t('1회 · 빠르게 확인만', '1 · quick check')}</option>
						<option value={3}>{t('3회 · 평균과 범위 보기', '3 · mean and range')}</option>
					</select>
				</Field>
				<Field label={t('메모', 'Note')}>
					<input value={draft.note} onChange={pick(onChange, 'note')} />
				</Field>
			</div>
		</Card>
	);
}

function DraftForm({ data, initial }: { data: NewExperimentData; initial: Draft }): ReactElement
{
	const [draft, setDraft] = useState(initial);
	const [error, setError] = useState('');
	const [sending, setSending] = useState(false);
	const onChange = (next: Partial<Draft>): void => setDraft((now) => ({ ...now, ...next }));
	const dataset = data.datasets.find((item) => item.id === draft.dataset);
	const here = runsHere(fitOf(draft.base), draft.settings.method);
	// 이 PC 에서 학습하면 학습 모니터로, 클라우드로 보내면 7-1 패키지 화면으로 가요
	const submit = (send: (request: NewExperiment) => Promise<string>): void =>
	{
		if (!dataset)
		{
			return;
		}
		const { method, ...settings } = draft.settings;
		setSending(true);
		setError('');
		const { base, rulebook, seeds, parent, note } = draft;
		const versions = { dataset: dataset.id, evalset: dataset.info.evalset, rulebook };
		send({ base_model: base, method, ...versions, seeds, parent, settings, note })
			.then((address) => window.location.assign(address))
			.catch((e: unknown) => setError(errorText(e)))
			.finally(() => setSending(false));
	};
	const train = (): void =>
		submit(async (request) => `#/train/${await createAndTrain(request) ?? ''}`);
	const cloud = (): void =>
		submit(async (request) => `#/train/cloud/${await createExperiment(request)}`);
	const blocked = sending || !dataset || !draft.rulebook;
	return (
		<>
			<Card title={t('모델 · 데이터', 'Model · data')}>
				<VersionFields draft={draft} onChange={onChange} data={data} />
				<PresetCards draft={draft} onChange={onChange} />
			</Card>
			<AugmentFields draft={draft} onChange={onChange} />
			<RecordFields draft={draft} onChange={onChange} data={data} />
			<details className="new-experiment__chips">
				<summary>{t('자동으로 정해진 설정 보기', 'Show the settings chosen automatically')}</summary>
				<ul>{settingChips(draft.settings).map((chip) => <li key={chip} className="mono">{chip}</li>)}</ul>
			</details>
			{error && <Alert>{error}</Alert>}
			<div className="new-experiment__submit">
				{here && <Button onClick={cloud} disabled={blocked}>{t('클라우드로 학습', 'Train in the cloud')}</Button>}
				<Button variant="primary" onClick={here ? train : cloud} disabled={blocked}>
					{here ? t('실험 만들고 학습 시작', 'Create and train') : t('실험 만들고 클라우드 패키지로', 'Create and package for the cloud')}
				</Button>
			</div>
		</>
	);
}

/** 새 실험: 프리셋만 고르면 나머지는 부모 실험이나 이 PC 에 맞춰 채워져요. from 은 부모 실험 id 나 베이스 모델이에요. */
export function NewExperimentPage({ from }: { from: string }): ReactElement
{
	const data = useNewExperimentData();
	const ready = data.loaded && !data.error;
	return (
		<div className="new-experiment">
			<PageHeader step={7} title={t('새 실험', 'New experiment')}>
				{t(
					'프리셋만 고르면 나머지 설정은 부모 실험이나 이 PC 에 맞춰 채워져요. 만들면 바로 학습을 줄 세워요.',
					'Pick a preset and the rest is filled in from the parent experiment or this PC. Creating it queues training right away.',
				)}
			</PageHeader>
			{data.error && <Alert>{data.error}</Alert>}
			{ready && data.datasets.length === 0 && (
				<Alert tone="info">{t('데이터셋이 아직 없어요. 5단계에서 평가셋과 데이터셋을 먼저 만들어요.', 'No dataset yet. Make an eval set and a dataset in step 5 first.')}</Alert>
			)}
			{ready
				? <DraftForm key={from} data={data} initial={initialDraft(from, data)} />
				: !data.error && <p className="muted">{t('불러오는 중…', 'Loading…')}</p>}
		</div>
	);
}
