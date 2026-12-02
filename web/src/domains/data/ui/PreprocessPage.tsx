import type { ReactElement } from 'react';

import { t } from '@/shared/i18n';
import { Alert, Badge, Button, Card, PageHeader, TechNote, TechNoteGrid } from '@/shared/ui';

import { fetchClipCounts, fetchPreprocess, startDraft } from '../api/pipelineApi';
import { type Step, useStep } from '../hooks/useStep';
import { FLAG_LABELS, pipelineSteps, type PreprocessSummary, removedSeconds } from '../model/pipeline';
import { hoursText, type ImportJob } from '../model/sources';
import { JobList } from './JobList';

interface Preprocess
{
	summary: PreprocessSummary;
	/** 상태 → 클립 수. */
	counts: Record<string, number>;
}

const KINDS = ['draft'] as const;

async function loadPreprocess(): Promise<Preprocess>
{
	const [summary, counts] = await Promise.all([fetchPreprocess(), fetchClipCounts()]);
	return { summary, counts };
}

function Steps({ summary }: { summary: PreprocessSummary }): ReactElement
{
	const done = summary.after.clips > 0;
	return (
		<Card
			title={t('가져올 때 자동으로 해요', 'Done automatically on import')}
			aside={<Badge tone={done ? 'success' : 'neutral'}>{done ? t('완료', 'Done') : t('대기', 'Waiting')}</Badge>}
		>
			<ol className="data-step__list">
				{pipelineSteps(summary).map((step, index) => (
					<li key={step.title}>
						<b>{index + 1}. {step.title}</b>
						<span className="muted">{step.desc}</span>
					</li>
				))}
			</ol>
		</Card>
	);
}

function BeforeAfter({ summary }: { summary: PreprocessSummary }): ReactElement
{
	return (
		<Card title={t('전처리 전후', 'Before and after')}>
			<div className="data-step__numbers">
				<span className="data-step__number">
					<span className="muted">{t('원본', 'Original')}</span>
					<b>{t(`${summary.before.files.toLocaleString()}개 파일`, `${summary.before.files.toLocaleString()} files`)}</b>
					<span className="muted">{hoursText(summary.before.seconds)} · {t('형식 제각각', 'mixed formats')}</span>
				</span>
				<span className="data-step__number">
					<span className="muted">{t('정리 후', 'After')}</span>
					<b>{t(`${summary.after.clips.toLocaleString()}개 클립`, `${summary.after.clips.toLocaleString()} clips`)}</b>
					<span className="muted">
						{hoursText(summary.after.seconds)} ·{' '}
						{t(`무음 ${hoursText(removedSeconds(summary))} 제거`, `${hoursText(removedSeconds(summary))} of silence removed`)}
					</span>
				</span>
			</div>
			<p className="muted">
				{t(
					`옵션: 스테레오는 모노로 합치기 · 앞뒤 ${summary.settings.pad_ms / 1000}초 여유 남기기. 배경 잡음 제거는 하지 않아요 (목소리까지 뭉개져요).`,
					`Options: stereo mixed to mono · ${summary.settings.pad_ms / 1000} s margin on each side. Background noise is not removed (it would smear voices too).`,
				)}
			</p>
		</Card>
	);
}

function Flagged({ summary }: { summary: PreprocessSummary }): ReactElement
{
	const counts = Object.entries(summary.flags)
		.map(([flag, n]) => `${FLAG_LABELS[flag] ?? flag} ${n}`);
	return (
		<Card
			title={t('표시 붙은 클립 · 들어보고 확인해 주세요', 'Flagged clips · please listen and check')}
			aside={counts.length ? <Badge tone="warning">{counts.join(' · ')}</Badge> : undefined}
		>
			{summary.flagged.length === 0 && <p className="muted">{t('표시 붙은 클립이 없어요.', 'No flagged clips.')}</p>}
			<ul className="data-step__clips">
				{summary.flagged.map((clip) => (
					<li key={clip.id}>
						<span className="data-step__clip">
							<span className="mono">{clip.id}</span>
							<Badge tone="warning">{clip.flags.map((flag) => FLAG_LABELS[flag] ?? flag).join(' · ')}</Badge>
							<span className="muted">{clip.source} · {clip.seconds.toFixed(1)}{t('초', ' s')} · {clip.status}</span>
						</span>
						<audio controls preload="none" src={`/api/clips/${clip.id}/audio`} aria-label={t(`${clip.id} 들어보기`, `Play ${clip.id}`)} />
					</li>
				))}
			</ul>
			<p className="muted">
				{t(
					'말 없음 클립은 빈 정답이 맞는지, 잡음 · 겹침 클립은 학습에 넣을지 4단계 검수에서 정해요.',
					'In step 4 review, decide whether no-speech clips really have an empty label and whether noisy or overlapping clips go into training.',
				)}
			</p>
		</Card>
	);
}

function DraftCard({ step }: { step: Step<Preprocess> }): ReactElement
{
	const fresh = step.data?.counts.new ?? 0;
	const busy = step.jobs.some((job) => job.status === 'queued' || job.status === 'running');
	return (
		<Card
			title={t('다음: AI 전사 초안', 'Next: AI transcript drafts')}
			aside={(
				<Button variant="primary" onClick={() => void step.run(startDraft)} disabled={!fresh || busy}>
					{t(`AI 초안 만들기 · ${fresh.toLocaleString()}개`, `Make AI drafts · ${fresh.toLocaleString()}`)}
				</Button>
			)}
		>
			<p className="muted">
				{t(
					'정답 없는(new) 클립에 오픈 Whisper(large-v3)로 초안을 달아요. GPU 작업이라 GPU 워커가 돌아야 해요. 상용 STT 는 쓰지 않아요.',
					'Adds drafts from open Whisper (large-v3) to clips without labels (new). It is a GPU job, so the GPU worker must run. No commercial STT is used.',
				)}
			</p>
		</Card>
	);
}

function draftText(job: ImportJob): string
{
	if (!job.result)
	{
		return '';
	}
	const [audio, clips] = [job.result.audio ?? 0, job.result.clips ?? 0];
	return t(`녹음 ${audio}개 · 클립 ${clips}개에 초안`, `Drafts for ${clips} clips in ${audio} recordings`);
}

function PreprocessNotes(): ReactElement
{
	return (
		<TechNoteGrid>
			<TechNote title={t('VAD 가 뭐야?', 'What is VAD?')}>
				{t(
					<p>
						Voice Activity Detection, 즉 <b>"지금 사람이 말하고 있나?"</b>를 판단하는 작은 모델이에요.
						여기선 Silero VAD 를 써요.
					</p>,
					<p>
						Voice Activity Detection: a small model that
						judges <b>"is someone speaking right now?"</b>.
						This studio uses Silero VAD.
					</p>,
				)}
				{t(
					<p>무음 구간을 잘라내면 학습 시간이 줄고, 모델이 조용한 데서 없는 말을 지어내는 <b>환각</b>도 줄어요.</p>,
					<p>Cutting silence shortens training and reduces <b>hallucination</b>, where
						the model invents words in quiet parts.</p>,
				)}
			</TechNote>
			<TechNote title={t('왜 16kHz, 왜 30초?', 'Why 16 kHz, why 30 seconds?')}>
				{t(
					<p>Whisper 는 <b>16kHz 소리만</b> 받도록 만들어졌어요. 44.1kHz 음악 파일도 16kHz 로 바꿔서 넣어요.</p>,
					<p>Whisper was built to take <b>16 kHz audio only</b>. Even 44.1 kHz music
						files are converted to 16 kHz.</p>,
				)}
				{t(
					<p>또 한 번에 <b>30초 창</b>으로 들어요. 그래서 학습 클립은 30초 이하로 미리 나눠요.</p>,
					<p>It also listens in <b>30-second windows</b>, so training clips are cut to 30
						s or less beforehand.</p>,
				)}
			</TechNote>
			<TechNote title={t('잡음은 지우면 안 돼?', 'Shouldn\'t noise be removed?')}>
				{t(
					<p>대부분 <b>지우지 않는 게 나아요.</b> 실제로 쓸 때도 잡음이 있으니까, 잡음 속에서 알아듣는 법을 배워야 해요.</p>,
					<p>Mostly <b>it is better not to.</b> Real use has noise too, so the model has
						to learn to understand through it.</p>,
				)}
				<p>
					{t(
						'잡음 제거 필터는 목소리까지 뭉개서 오히려 인식률을 떨어뜨릴 때가 많아요.',
						'Noise filters often smear voices as well and end up lowering accuracy.',
					)}
				</p>
			</TechNote>
		</TechNoteGrid>
	);
}

/** 3단계 전처리: 가져올 때 자동으로 한 정리를 보여주고, 표시 붙은 클립을 들어보고, AI 초안으로 넘어가요. */
export function PreprocessPage(): ReactElement
{
	const step = useStep(loadPreprocess, KINDS);
	return (
		<div className="data-step">
			<PageHeader step={3} title={t('전처리', 'Preprocess')}>
				{t(
					'제각각인 음성 파일을 Whisper 가 먹기 좋은 모양으로 맞춰요. 가져올 때 자동으로 해서 따로 누를 것은 없어요.',
					'Mixed audio files are shaped the way Whisper likes them. It happens automatically on import, so there is nothing to press.',
				)}
			</PageHeader>
			{step.error && <Alert>{step.error}</Alert>}
			{step.data && (
				<div className="data-step__grid">
					<Steps summary={step.data.summary} />
					<BeforeAfter summary={step.data.summary} />
				</div>
			)}
			{step.data && <Flagged summary={step.data.summary} />}
			<DraftCard step={step} />
			<JobList
				title={t('AI 초안 작업', 'AI draft jobs')}
				jobs={step.jobs}
				name={() => t('large-v3 초안', 'large-v3 drafts')}
				result={draftText}
				run={step.run}
			/>
			<PreprocessNotes />
			<a className="data-step__next" href="#/review">{t('전사 · 검수로 이동 →', 'Go to Transcribe · review →')}</a>
		</div>
	);
}
