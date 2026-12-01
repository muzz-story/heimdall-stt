import './TrainPage.css';

import { type ReactElement, useEffect, useState } from 'react';

import type { Env } from '@/domains/environment';
import { errorText } from '@/shared/api/http';
import { Alert, Button, Card, Field, jobStatusLabel, PageHeader } from '@/shared/ui';

import { resumeTraining } from '../api/jobApi';
import { useExperiment } from '../hooks/useExperiment';
import { useJobActivity } from '../hooks/useJobActivity';
import { useLiveJob } from '../hooks/useLiveJob';
import { useTrainJobs } from '../hooks/useTrainJobs';
import { findRetry, isActive, jobLabel, pickJob } from '../model/job';
import type { Experiment, Job, Progress } from '../model/types';
import { JobLog } from './JobLog';
import { JobMonitor } from './JobMonitor';
import { TrainNotes } from './TrainNotes';

function JobPicker({ jobs, chosen }: { jobs: Job[]; chosen: number | null }): ReactElement
{
	return (
		<Field label="학습 작업" inline>
			<select value={chosen ?? ''} onChange={(e) => window.location.assign(`#/train/${e.target.value}`)}>
				{jobs.map((item) => (
					<option key={item.id} value={item.id}>
						{jobLabel(item)} · {jobStatusLabel(item.status)}
					</option>
				))}
			</select>
		</Field>
	);
}

interface ExperimentChipsProps
{
	experiment: Experiment | null;
	job: Job;
}

function ExperimentChips({ experiment, job }: ExperimentChipsProps): ReactElement | null
{
	if (!experiment)
	{
		return null;
	}
	const { config } = experiment;
	return (
		<ul className="train-page__chips" aria-label="실험 설정">
			<li>베이스 <b className="mono">{config.base_model}</b> · {config.method}</li>
			<li>학습셋 <b className="mono">{experiment.dataset}</b></li>
			<li>평가셋 <b className="mono">{experiment.evalset}</b> (분리됨)</li>
			<li>배치 {config.batch_size} × 누적 {config.grad_accum} · 시드 {String(job.input.seed)}</li>
			{job.created_by && <li>시작 <b>{job.created_by}</b></li>}
		</ul>
	);
}

interface JobViewProps
{
	job: Job;
	jobs: Job[];
	rows: Progress[];
	env: Env | null;
}

/** 멈춘 · 실패한 학습을 마지막 체크포인트부터 다시 돌리는 줄이에요. */
function ResumeBar({ job }: { job: Job }): ReactElement
{
	const [error, setError] = useState('');
	const resume = (): void =>
	{
		resumeTraining(job)
			.then((id) => window.location.assign(`#/train/${id}`))
			.catch((e: unknown) => setError(errorText(e)));
	};
	return (
		<Alert tone="info">
			<span className="train-page__resume">
				체크포인트는 에폭이 끝날 때마다 남아요. 이어서 하면 마지막 체크포인트부터 다시 돌고, 없으면 처음부터예요.
				<Button size="sm" onClick={resume}>이어서 학습</Button>
			</span>
			{error && <span className="train-page__resume-error">{error}</span>}
		</Alert>
	);
}

function JobView({ job, jobs, rows, env }: JobViewProps): ReactElement
{
	const experiment = useExperiment(job.input.experiment);
	const retry = findRetry(job, jobs);
	const stopped = job.status === 'canceled' || job.status === 'failed';
	const activity = useJobActivity(job.id, isActive(job.status));
	return (
		<>
			<ExperimentChips experiment={experiment} job={job} />
			<JobMonitor
				job={job}
				rows={rows}
				env={env}
				experiment={experiment}
				activity={activity}
			/>
			{stopped && !retry && <ResumeBar job={job} />}
			{retry && (
				<Alert tone="info">
					이 학습 다음에 같은 실험 · 시드로 다시 한 학습이 있어요:{' '}
					<a href={`#/train/${retry.id}`}>{jobLabel(retry)}</a>
				</Alert>
			)}
			<JobLog lines={activity.lines} live={isActive(job.status)} />
		</>
	);
}

function HeaderActions({ jobs, chosen }: { jobs: Job[]; chosen: number | null }): ReactElement
{
	return (
		<span className="train-page__actions">
			{jobs.length > 0 && <JobPicker jobs={jobs} chosen={chosen} />}
			<a className="button button--secondary" href="#/train/cloud">클라우드 학습</a>
			<a className="button button--primary" href="#/train/new">새 실험</a>
		</span>
	);
}

/** 7단계 학습 모니터: 진행 · 예상 완료 · 손실 / dev CER 그래프 · VRAM · 체크포인트를 봐요. */
export function TrainPage({ jobId, env }: { jobId: number | null; env: Env | null }): ReactElement
{
	const { jobs, reload } = useTrainJobs();
	const chosen = pickJob(jobId, jobs);
	const { job, rows } = useLiveJob(chosen);
	// 보던 작업이 끝나거나 메모리 부족으로 다시 줄 서면 목록(상태 · 재시도 작업)도 다시 읽어요
	const status = job?.status;
	useEffect(reload, [reload, jobId, status]);
	return (
		<div className="train-page">
			<PageHeader step={7} title="학습" aside={<HeaderActions jobs={jobs} chosen={chosen} />}>
				학습이 어디까지 왔는지, 언제 끝나는지, 잘 배우고 있는지 봐요. 창을 닫아도 학습은 계속 돌아요.
			</PageHeader>
			{job
				? <JobView key={job.id} job={job} jobs={jobs} rows={rows} env={env} />
				: (
					<Card>
						<p className="muted">
							아직 학습 작업이 없어요. <a href="#/train/new">새 실험</a>을 만들면 학습을 줄 세워요.
						</p>
					</Card>
				)}
			<TrainNotes />
		</div>
	);
}
