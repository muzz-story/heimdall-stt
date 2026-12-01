import type { ReactElement } from 'react';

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
		<Card title="가져올 때 자동으로 해요" aside={<Badge tone={done ? 'success' : 'neutral'}>{done ? '완료' : '대기'}</Badge>}>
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
		<Card title="전처리 전후">
			<div className="data-step__numbers">
				<span className="data-step__number">
					<span className="muted">원본</span>
					<b>{summary.before.files.toLocaleString('ko-KR')}개 파일</b>
					<span className="muted">{hoursText(summary.before.seconds)} · 형식 제각각</span>
				</span>
				<span className="data-step__number">
					<span className="muted">정리 후</span>
					<b>{summary.after.clips.toLocaleString('ko-KR')}개 클립</b>
					<span className="muted">
						{hoursText(summary.after.seconds)} · 무음{' '}
						{hoursText(removedSeconds(summary))} 제거
					</span>
				</span>
			</div>
			<p className="muted">
				옵션: 스테레오는 모노로 합치기 · 앞뒤 {summary.settings.pad_ms / 1000}초 여유 남기기.
				배경 잡음 제거는 하지 않아요 (목소리까지 뭉개져요).
			</p>
		</Card>
	);
}

function Flagged({ summary }: { summary: PreprocessSummary }): ReactElement
{
	const counts = Object.entries(summary.flags)
		.map(([flag, n]) => `${FLAG_LABELS[flag] ?? flag} ${n}`);
	return (
		<Card title="표시 붙은 클립 · 들어보고 확인해 주세요" aside={counts.length ? <Badge tone="warning">{counts.join(' · ')}</Badge> : undefined}>
			{summary.flagged.length === 0 && <p className="muted">표시 붙은 클립이 없어요.</p>}
			<ul className="data-step__clips">
				{summary.flagged.map((clip) => (
					<li key={clip.id}>
						<span className="data-step__clip">
							<span className="mono">{clip.id}</span>
							<Badge tone="warning">{clip.flags.map((flag) => FLAG_LABELS[flag] ?? flag).join(' · ')}</Badge>
							<span className="muted">{clip.source} · {clip.seconds.toFixed(1)}초 · {clip.status}</span>
						</span>
						<audio controls preload="none" src={`/api/clips/${clip.id}/audio`} aria-label={`${clip.id} 들어보기`} />
					</li>
				))}
			</ul>
			<p className="muted">
				말 없음 클립은 빈 정답이 맞는지, 잡음 · 겹침 클립은 학습에 넣을지 4단계 검수에서 정해요.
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
			title="다음: AI 전사 초안"
			aside={(
				<Button variant="primary" onClick={() => void step.run(startDraft)} disabled={!fresh || busy}>
					AI 초안 만들기 · {fresh.toLocaleString('ko-KR')}개
				</Button>
			)}
		>
			<p className="muted">
				정답 없는(new) 클립에 오픈 Whisper(large-v3)로 초안을 달아요. GPU 작업이라 GPU 워커가 돌아야 해요.
				상용 STT 는 쓰지 않아요.
			</p>
		</Card>
	);
}

function draftText(job: ImportJob): string
{
	return job.result ? `녹음 ${job.result.audio ?? 0}개 · 클립 ${job.result.clips ?? 0}개에 초안` : '';
}

function PreprocessNotes(): ReactElement
{
	return (
		<TechNoteGrid>
			<TechNote title="VAD 가 뭐야?">
				<p>
					Voice Activity Detection, 즉 <b>"지금 사람이 말하고 있나?"</b>를 판단하는 작은 모델이에요.
					여기선 Silero VAD 를 써요.
				</p>
				<p>무음 구간을 잘라내면 학습 시간이 줄고, 모델이 조용한 데서 없는 말을 지어내는 <b>환각</b>도 줄어요.</p>
			</TechNote>
			<TechNote title="왜 16kHz, 왜 30초?">
				<p>Whisper 는 <b>16kHz 소리만</b> 받도록 만들어졌어요. 44.1kHz 음악 파일도 16kHz 로 바꿔서 넣어요.</p>
				<p>또 한 번에 <b>30초 창</b>으로 들어요. 그래서 학습 클립은 30초 이하로 미리 나눠요.</p>
			</TechNote>
			<TechNote title="잡음은 지우면 안 돼?">
				<p>대부분 <b>지우지 않는 게 나아요.</b> 실제로 쓸 때도 잡음이 있으니까, 잡음 속에서 알아듣는 법을 배워야 해요.</p>
				<p>잡음 제거 필터는 목소리까지 뭉개서 오히려 인식률을 떨어뜨릴 때가 많아요.</p>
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
			<PageHeader step={3} title="전처리">
				제각각인 음성 파일을 Whisper 가 먹기 좋은 모양으로 맞춰요. 가져올 때 자동으로 해서 따로 누를 것은 없어요.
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
				title="AI 초안 작업"
				jobs={step.jobs}
				name={() => 'large-v3 초안'}
				result={draftText}
				run={step.run}
			/>
			<PreprocessNotes />
			<a className="data-step__next" href="#/review">전사 · 검수로 이동 →</a>
		</div>
	);
}
