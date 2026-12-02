import './EvalJobs.css';

import { type ReactElement, useState } from 'react';

import { t } from '@/shared/i18n';
import { useJobLog } from '@/shared/api/jobLog';
import { Button, Card, JobStatusBadge, LogBox, ProgressBar } from '@/shared/ui';

import { retryJob } from '../api/evalApi';
import type { EvalData } from '../hooks/useEvalData';
import { experimentJobs, isActiveJob, jobName, jobProgressText } from '../model/jobs';
import type { EvalJob, Experiment } from '../model/types';

/** 도는 작업의 진행 막대와 "지금" 줄(로그 마지막 줄)이에요. 모델을 올리는 동안은 진행 줄이 아직 없어요. */
function Running({ job }: { job: EvalJob }): ReactElement
{
	const now = useJobLog(job.id, true).at(-1);
	return (
		<div className="eval-jobs__live">
			{job.progress && (
				<span className="eval-jobs__progress">
					<ProgressBar value={job.progress.step} max={job.progress.of} label={t('채점 진행', 'Scoring progress')} />
					<span className="muted">{jobProgressText(job.progress)}</span>
				</span>
			)}
			<p className="eval-jobs__now">
				<strong>{t('지금', 'Now')}</strong> <span className="mono">{now ?? t('시작하는 중', 'starting')}</span>
			</p>
		</div>
	);
}

/** 펼친 작업의 로그예요. 도는 동안 다시 읽어요. */
function JobLogPanel({ job }: { job: EvalJob }): ReactElement
{
	return <LogBox lines={useJobLog(job.id, isActiveJob(job))} />;
}

/** 오류는 마지막 줄만 보여줘요 (전체는 로그). */
function errorLine(error: string): string
{
	return error.trim().split('\n').at(-1) ?? error;
}

interface RowProps
{
	job: EvalJob;
	name: string;
	run: EvalData['run'];
}

function JobRow({ job, name, run }: RowProps): ReactElement
{
	const [open, setOpen] = useState(false);
	// test 는 최종 채점이라 다시 하기로 열지 않아요 (서버도 막아요)
	const retry = (job.status === 'failed' || job.status === 'canceled') && job.input.split !== 'test';
	return (
		<li className="eval-jobs__row">
			<div className="eval-jobs__head">
				<span className="mono">#{job.id}</span>
				<JobStatusBadge status={job.status} />
				<span>{name}</span>
				<span className="eval-jobs__actions">
					{retry && <Button size="sm" onClick={() => run(() => retryJob(job.id))}>{t('다시 하기', 'Retry')}</Button>}
					<Button size="sm" onClick={() => setOpen(!open)}>{open ? t('로그 닫기', 'Hide log') : t('로그 보기', 'View log')}</Button>
				</span>
			</div>
			{job.status === 'queued' && <p className="muted">{t('앞 작업이 끝나 GPU 가 비면 시작해요', 'Starts when earlier jobs finish and the GPU is free')}</p>}
			{job.status === 'running' && <Running job={job} />}
			{job.error && <p className="eval-jobs__error">{errorLine(job.error)}</p>}
			{open && <JobLogPanel job={job} />}
		</li>
	);
}

interface EvalJobsProps
{
	data: EvalData;
	experiment: Experiment;
}

/** 이 실험의 최근 채점 · 합치기 · 변환 작업이에요: 상태 · 진행 · 지금 하는 일 · 오류 · 로그. */
export function EvalJobs({ data, experiment }: EvalJobsProps): ReactElement | null
{
	const jobs = experimentJobs(data.jobs, data.models, experiment);
	if (!jobs.length)
	{
		return null;
	}
	const live = jobs.some(isActiveJob) ? t(' · 도는 동안 몇 초마다 다시 읽어요', ' · re-read every few seconds while running') : '';
	const aside = <span className="muted">{t(`최근 ${jobs.length}개`, `latest ${jobs.length}`)}{live}</span>;
	return (
		<Card title={t('채점 작업', 'Scoring jobs')} aside={aside}>
			<ul className="eval-jobs">
				{jobs.map((job) => (
					<JobRow
						key={job.id}
						job={job}
						name={jobName(job, data.models, experiment)}
						run={data.run}
					/>
				))}
			</ul>
		</Card>
	);
}
