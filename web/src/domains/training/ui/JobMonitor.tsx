import './JobMonitor.css';

import type { ReactElement } from 'react';

import type { Env } from '@/domains/environment';
import { t } from '@/shared/i18n';
import { formatEta } from '@/shared/lib/format';
import { Alert, Badge, Button, Card, JobStatusBadge, ProgressBar } from '@/shared/ui';

import { cancelJob } from '../api/jobApi';
import type { Activity } from '../hooks/useJobActivity';
import { isActive, stepsDone } from '../model/job';
import type { Experiment, Job, Progress } from '../model/types';
import { CheckpointList, GpuNow, VramMeter } from './JobSide';
import { TrainingChart } from './TrainingChart';

function ClockIcon(): ReactElement
{
	return (
		<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
			<circle cx="12" cy="12" r="9" />
			<path d="M12 7v5l3 2" />
		</svg>
	);
}

function StepText({ job }: { job: Job }): ReactElement
{
	const progress = job.progress;
	if (!progress)
	{
		return <span className="muted">{job.status === 'queued' ? t('GPU 가 비면 시작해요', 'Starts when the GPU is free') : t('준비 중', 'Preparing')}</span>;
	}
	return (
		<span className="job-monitor__steps mono">
			{stepsDone(job).toLocaleString()} / {progress.of.toLocaleString()} {t('스텝', 'steps')}
			{progress.epoch !== undefined && ` · ${t('에폭', 'epoch')} ${progress.epoch.toFixed(2)}`}
		</span>
	);
}

/** 도는 동안 로그의 마지막 줄을 "지금 하는 일" 로 보여줘요 (모델 불러오기 · 채점처럼 진행 줄이 멈출 때). */
function NowLine({ job, lines }: { job: Job; lines: string[] }): ReactElement | null
{
	const now = lines.at(-1);
	if (!isActive(job.status) || !now)
	{
		return null;
	}
	return <p className="job-monitor__now"><strong>{t('지금', 'Now')}</strong> <span className="mono">{now}</span></p>;
}

interface JobMonitorProps
{
	job: Job;
	rows: Progress[];
	env: Env | null;
	experiment: Experiment | null;
	activity: Activity;
}

/** 학습 하나의 진행 · 예상 완료 · 그래프 · VRAM · 체크포인트를 한 카드에 모아요. */
export function JobMonitor({ job, rows, env, experiment, activity }: JobMonitorProps): ReactElement
{
	const of = job.progress?.of ?? rows.at(-1)?.of ?? 0;
	const title = experiment ? `${experiment.config.base_model} · ${experiment.config.method}` : t('학습', 'Training');
	const aside = (
		<>
			<StepText job={job} />
			{job.status === 'running' && job.progress && (
				<Badge tone="primary"><ClockIcon />{formatEta(job.progress.eta_s)}</Badge>
			)}
			<JobStatusBadge status={job.status} />
			{isActive(job.status) && (
				<Button variant="danger" size="sm" onClick={() => void cancelJob(job.id)}>{t('중지', 'Stop')}</Button>
			)}
		</>
	);
	return (
		<Card className="job-monitor" title={<span className="mono">{title}</span>} aside={aside}>
			<ProgressBar value={stepsDone(job)} max={of} label={t('학습 스텝', 'Training steps')} />
			<NowLine job={job} lines={activity.lines} />
			{job.error && <Alert>{job.error}</Alert>}
			<div className="job-monitor__body">
				<div className="job-monitor__chart"><TrainingChart rows={rows} maxStep={of} /></div>
				<div className="job-monitor__side">
					<GpuNow gpus={activity.gpus} />
					<VramMeter rows={rows} env={env} />
					<CheckpointList rows={rows} />
				</div>
			</div>
		</Card>
	);
}
