import './JobList.css';

import { type ReactElement, useState } from 'react';

import { t } from '@/shared/i18n';
import { Button, Card, JobStatusBadge, ProgressBar } from '@/shared/ui';

import { deleteJob, retryJob } from '../api/pipelineApi';
import { type ImportJob, progressText } from '../model/sources';

/** 요청을 보내고 목록을 다시 읽어요 (단계 화면의 run). */
type Run = (action: () => Promise<unknown>) => Promise<boolean>;

interface JobListProps
{
	title: string;
	jobs: readonly ImportJob[];
	/** 작업 이름 (출처 · 폴더 · 버전 이름). */
	name: (job: ImportJob) => string;
	/** 끝난 작업의 결과 한 줄. */
	result: (job: ImportJob) => string;
	run: Run;
}

/** 실패 · 중지된 작업의 다시 하기 · 기록 지우기예요. 지우기는 한 번 더 눌러요. */
function EndedActions({ job, run }: { job: ImportJob; run: Run }): ReactElement
{
	const [sure, setSure] = useState(false);
	return (
		<span className="data-jobs__actions">
			<Button size="sm" onClick={() => void run(() => retryJob(job.id))}>{t('다시 하기', 'Retry')}</Button>
			<Button
				size="sm"
				variant="danger"
				title={t('이 작업 줄과 로그를 지워요. 이미 가져온 녹음 · 클립은 남아요', 'Removes this job row and its log. Imported recordings and clips stay')}
				onClick={() => (sure ? void run(() => deleteJob(job.id)) : setSure(true))}
			>
				{sure ? t('정말 지워요', 'Really delete') : t('기록 지우기', 'Clear')}
			</Button>
		</span>
	);
}

/** 이 단계 작업의 상태 · 진행률 · 결과 · 오류예요. 작업이 없으면 그리지 않아요. */
export function JobList({ title, jobs, name, result, run }: JobListProps): ReactElement | null
{
	if (!jobs.length)
	{
		return null;
	}
	return (
		<Card title={title}>
			<ul className="data-jobs">
				{jobs.map((job) => (
					<li key={job.id}>
						<span className="mono">#{job.id}</span>
						<JobStatusBadge status={job.status} />
						<span>{name(job)}</span>
						{job.created_by && <span className="muted">· {job.created_by}</span>}
						<span className="muted">{result(job)}</span>
						{(job.status === 'failed' || job.status === 'canceled') && (
							<EndedActions job={job} run={run} />
						)}
						{job.status === 'running' && job.progress && (
							<span className="data-jobs__progress">
								<ProgressBar
									value={job.progress.step}
									max={job.progress.of}
									label={title}
								/>
								<span className="muted">{progressText(job.progress, job.started)}</span>
							</span>
						)}
						{job.error && <span className="data-jobs__error">{job.error}</span>}
					</li>
				))}
			</ul>
		</Card>
	);
}
