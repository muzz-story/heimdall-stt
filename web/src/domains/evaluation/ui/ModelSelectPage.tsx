import './ModelSelectPage.css';

import { type ReactElement, useState } from 'react';

import { t } from '@/shared/i18n';
import { formatPercent, formatPoints } from '@/shared/lib/format';
import { Alert, Badge, Button, Card, DataTable, Field, PageHeader, TechNote, TechNoteGrid } from '@/shared/ui';

import { queueEvaluation } from '../api/evalApi';
import { type EvalData, useEvalData } from '../hooks/useEvalData';
import { useVersions, type Versions } from '../hooks/useVersions';
import { type Candidate, CANDIDATES, scoutRequests } from '../model/candidates';
import { candidateScore, halfWidth } from '../model/scores';

const SCOUT = CANDIDATES.filter((candidate) => candidate.scout).map((candidate) => candidate.name);

/** 사전 테스트를 할 평가셋 · 규칙서예요. */
interface Target
{
	evalset: string;
	rulebook: string;
}

/** 사용자가 고른 것, 없으면 최근 실험 것, 그것도 없으면 첫 버전이에요. */
function defaultTarget(data: EvalData, versions: Versions): Target
{
	const latest = data.experiments[0];
	return {
		evalset: latest?.evalset ?? versions.evalsets[0]?.id ?? '',
		rulebook: latest?.rulebook ?? versions.rulebooks[0]?.id ?? '',
	};
}

function useTarget(data: EvalData, versions: Versions): [Target, (next: Partial<Target>) => void]
{
	const [chosen, setChosen] = useState<Partial<Target>>({});
	const target = { ...defaultTarget(data, versions), ...chosen };
	return [target, (next) => setChosen((now) => ({ ...now, ...next }))];
}

/** 지금 채점 중인 허깅페이스 모델 이름이에요. */
function measuring(data: EvalData): Set<string>
{
	return new Set(data.pending.flatMap((job) => (job.kind === 'evaluate' && job.input.model ? [job.input.model] : [])));
}

interface ScoutProps
{
	data: EvalData;
	versions: Versions;
	target: Target;
	onTarget: (next: Partial<Target>) => void;
}

function ScoutCard({ data, versions, target, onTarget }: ScoutProps): ReactElement
{
	const busy = measuring(data);
	const requests = scoutRequests(data.scores, SCOUT, busy, target);
	const done = SCOUT.filter((name) => candidateScore(data.scores, name, target.evalset)).length;
	const evalset = versions.evalsets.find((version) => version.id === target.evalset);
	const clips = evalset?.info.dev?.clips ?? 0;
	const queue = (): void => data.run(() => Promise.all(requests.map(queueEvaluation)));
	const aside = (
		<>
			<Badge tone={done === SCOUT.length ? 'success' : 'neutral'}>{done}/{SCOUT.length} {t('개 완료', 'done')}</Badge>
			<Button variant="primary" size="sm" onClick={queue} disabled={requests.length === 0 || !target.evalset}>
				{t('사전 테스트', 'Scout test')}
			</Button>
		</>
	);
	return (
		<Card title={t('빠른 사전 테스트 (Scout)', 'Quick scout test')} aside={aside}>
			<p className="model-select__lead">
				{t(
					`평가셋 dev ${clips}클립을 후보 ${SCOUT.length}개로 받아써서 학습 전 실력을 재요. 처음 재는 모델은 허깅페이스에서 내려받아요 (large-v3 는 약 3GB).`,
					`Transcribes the ${clips} dev clips with ${SCOUT.length} candidates to measure skill before training. Models measured for the first time are downloaded from Hugging Face (large-v3 is about 3GB).`,
				)}
			</p>
			<div className="model-select__target">
				<Field label={t('평가셋', 'Eval set')} inline>
					<select
						value={target.evalset}
						onChange={(e) => onTarget({ evalset: e.target.value })}
					>
						{versions.evalsets.map(({ id }) => <option key={id}>{id}</option>)}
					</select>
				</Field>
				<Field label={t('규칙서', 'Rulebook')} inline>
					<select
						value={target.rulebook}
						onChange={(e) => onTarget({ rulebook: e.target.value })}
					>
						{versions.rulebooks.map(({ id }) => <option key={id}>{id}</option>)}
					</select>
				</Field>
			</div>
		</Card>
	);
}

interface CerCellProps
{
	candidate: Candidate;
	data: EvalData;
	target: Target;
}

/** 학습 전 CER 칸이에요. 숫자만 두고, 재기 버튼은 오른쪽 할 일 칸에 둬요. */
function CerCell({ candidate, data, target }: CerCellProps): ReactElement
{
	const found = candidateScore(data.scores, candidate.name, target.evalset);
	if (found)
	{
		return <>{formatPercent(found.cer)} <span className="muted">±{formatPoints(halfWidth(found))}</span></>;
	}
	return <span className="muted">{measuring(data).has(candidate.name) ? t('재는 중…', 'Measuring…') : '—'}</span>;
}

/** 할 일 칸: 안 쟀으면 재기, 그리고 이 모델로 학습 (이 PC 로 버거우면 클라우드 학습). */
function Actions({ candidate, data, target }: CerCellProps): ReactElement
{
	const idle = !candidateScore(data.scores, candidate.name, target.evalset)
		&& !measuring(data).has(candidate.name);
	const queue = (): void => data.run(() =>
		queueEvaluation({ model: candidate.name, split: 'dev', ...target }));
	const cloud = candidate.fit === 'cloud';
	return (
		<span className="model-select__actions">
			{idle && <Button size="sm" onClick={queue} disabled={!target.evalset}>{t('재기', 'Measure')}</Button>}
			<a
				className="button button--secondary button--sm"
				href={cloud ? '#/train/cloud' : `#/train/new/${encodeURIComponent(candidate.name)}`}
			>
				{cloud ? t('클라우드 학습', 'Cloud training') : t('이 모델로 학습', 'Train this model')}
			</a>
		</span>
	);
}

function CandidateTable(props: Omit<CerCellProps, 'candidate'>): ReactElement
{
	return (
		<DataTable label={t('학습 베이스 후보', 'Base model candidates')}>
			<thead>
				<tr>
					<th>{t('모델', 'Model')}</th>
					<th className="data-table__num">{t('크기', 'Size')}</th>
					<th>{t('이 PC 에서 학습', 'Training on this PC')}</th>
					<th>{t('CPU 에서 실행', 'Running on CPU')}</th>
					<th className="data-table__num">{t('학습 전 CER (dev)', 'CER before training (dev)')}</th>
					<th><span className="sr-only">{t('재기 · 학습하기', 'Measure · train')}</span></th>
				</tr>
			</thead>
			<tbody>
				{CANDIDATES.map((candidate) => (
					<tr key={candidate.name}>
						<td>
							<span className="mono">{candidate.name.replace('openai/', '')}</span>
							{candidate.recommended && <> <Badge tone="primary">{t('추천', 'Recommended')}</Badge></>}
						</td>
						<td className="data-table__num">{candidate.size}</td>
						<td className={`model-select__fit model-select__fit--${candidate.fit}`}>
							{candidate.train}
						</td>
						<td>{candidate.cpu}</td>
						<td className="data-table__num"><CerCell candidate={candidate} {...props} /></td>
						<td><Actions candidate={candidate} {...props} /></td>
					</tr>
				))}
			</tbody>
		</DataTable>
	);
}

function ModelNotes(): ReactElement
{
	return (
		<TechNoteGrid>
			<TechNote title={t('왜 학습용이랑 실행용이 따로야?', 'Why separate training and runtime formats?')}>
				{t(
					<p>
						<b>학습용(Transformers)</b>은 숫자를 고칠 수 있게 열린 형식이고, <b>실행용(CTranslate2)</b>은
						받아쓰기만 빠르게 하도록 굳힌 형식이에요.
					</p>,
					<p>
						<b>Training (Transformers)</b> is an open format whose numbers can
						change; <b>runtime (CTranslate2)</b>
						is a frozen format built only to transcribe fast.
					</p>,
				)}
				<p>
					{t(
						'그래서 학습은 원본으로 하고, 끝나면 9단계에서 CT2 로 변환해요. faster-whisper 가 이 CT2 모델을 돌려요.',
						'So training uses the original, and step 9 converts the result to CT2, which faster-whisper runs.',
					)}
				</p>
			</TechNote>
			<TechNote title={t('왜 처음부터 안 만들어?', 'Why not build from scratch?')}>
				<p>
					{t(
						'Whisper 는 약 68만 시간의 음성으로 학습됐어요. 개인이 그만큼 모아 학습하기는 어려워요.',
						'Whisper was trained on about 680,000 hours of audio. Few people can collect and train on that much.',
					)}
				</p>
				{t(
					<p>이미 듣는 법을 아는 모델에 <b>내 데이터로 조금 더 가르치는 것</b>이 파인튜닝이에요. 몇 시간 데이터로도 효과가 나요.</p>,
					<p>Fine-tuning is <b>teaching a model that already knows how to listen a bit
						more with your data</b>. A few hours of data already help.</p>,
				)}
			</TechNote>
			<TechNote title={t('인코더와 디코더', 'Encoder and decoder')}>
				{t(
					<p><b>인코더</b>(귀)는 소리에서 특징을 뽑아요. 사투리 · 전화 음질 · 잡음에 강해지려면 여기를 가르쳐요.</p>,
					<p>The <b>encoder</b> (the ear) extracts features from sound. Train it to get
						better at dialects, phone audio and noise.</p>,
				)}
				{t(
					<p><b>디코더</b>(받아쓰는 손)는 특징을 글자로 적어요. 용어 · 숫자 표기 · 띄어쓰기는 여기서 좋아져요.</p>,
					<p>The <b>decoder</b> (the writing hand) turns features into text. Terms,
						number notation and spacing improve here.</p>,
				)}
			</TechNote>
			<TechNote title={t('turbo 는 뭐가 달라?', 'What is different about turbo?')}>
				{t(
					<p>large-v3 에서 <b>디코더를 32층에서 4층으로 줄인</b> 모델이에요. 인코더는 그대로라 정확도는 비슷한데 훨씬 빨라요.</p>,
					<p>It is large-v3 with <b>the decoder cut from 32 layers to 4</b>. The encoder
						is unchanged, so accuracy is similar but much faster.</p>,
				)}
				<p>{t('번역 기능은 빠졌지만 받아쓰기만 할 거라 괜찮아요.', 'Translation was dropped, which is fine for transcription only.')}</p>
			</TechNote>
		</TechNoteGrid>
	);
}

/** 6단계 모델 선택: 후보 베이스 모델의 크기 · 학습 가능 여부 · 학습 전 CER 을 나란히 봐요. */
export function ModelSelectPage(): ReactElement
{
	const data = useEvalData();
	const versions = useVersions();
	const [target, setTarget] = useTarget(data, versions);
	const error = data.error || versions.error;
	return (
		<div className="model-select">
			<PageHeader step={6} title={t('모델 선택', 'Choose a model')}>
				{t(
					'처음부터 만들지 않고, 이미 똑똑한 Whisper 하나를 골라 한국어를 더 가르쳐요.',
					'Instead of starting from scratch, pick an already capable Whisper and teach it more of your language.',
				)}
			</PageHeader>
			{error && <Alert>{error}</Alert>}
			{versions.evalsets.length === 0 && !error && (
				<Alert tone="info">{t('평가셋이 아직 없어요. 5단계에서 평가셋을 만들면 후보를 잴 수 있어요.', 'No eval set yet. Make one in step 5 to measure the candidates.')}</Alert>
			)}
			<ScoutCard data={data} versions={versions} target={target} onTarget={setTarget} />
			<Card title={t('학습 베이스 후보 · Transformers', 'Base model candidates · Transformers')}>
				<CandidateTable data={data} target={target} />
				<p className="muted">
					{t(
						'학습 가능 여부는 RTX 4060 8GB(학습에 약 6GB) 기준이에요. 학습 전 CER 은 8단계에서 원본 점수로도 써요.',
						'Trainability assumes an RTX 4060 8GB (about 6GB for training). The CER before training is also the original\'s score in step 8.',
					)}
				</p>
			</Card>
			<ModelNotes />
		</div>
	);
}
