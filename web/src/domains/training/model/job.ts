// 학습 작업 규칙이에요. 화면 · API 와 상관없는 계산만 둬요.

import { t } from '@/shared/i18n';

import type { Job, JobStatus } from './types';

const ACTIVE: ReadonlySet<JobStatus> = new Set(['queued', 'running']);

/** 아직 끝나지 않은 작업(대기 · 진행 중)인지 봐요. */
export function isActive(status: JobStatus): boolean
{
	return ACTIVE.has(status);
}

/** 작업 고르기에 쓰는 이름이에요: "#3 · exp-001 · 시드 1 · 배치 32". */
export function jobLabel(job: Job): string
{
	const { experiment, seed, batch_size: batch } = job.input;
	const batchText = typeof batch === 'number' ? ` · ${t('배치', 'batch')} ${batch}` : '';
	return `#${job.id} · exp-${String(experiment).padStart(3, '0')} · ${t('시드', 'seed')} ${String(seed)}${batchText}`;
}

/** 볼 작업이에요: 주소로 고른 것 → 진행 중인 것 → 가장 최근 것. */
export function pickJob(jobId: number | null, jobs: readonly Job[]): number | null
{
	return jobId ?? jobs.find((job) => isActive(job.status))?.id ?? jobs[0]?.id ?? null;
}

/** 메모리가 모자라 같은 실험 · 시드로 다시 줄 선 다음 작업이에요. */
export function findRetry(job: Job, jobs: readonly Job[]): Job | undefined
{
	return jobs.find((other) => other.id > job.id
		&& other.input.experiment === job.input.experiment && other.input.seed === job.input.seed);
}

/** 끝난 스텝 수예요. 진행률 줄은 몇 스텝마다 나와서, 끝난 학습은 전체 스텝으로 채워요. */
export function stepsDone(job: Job): number
{
	if (!job.progress)
	{
		return 0;
	}
	return job.status === 'done' ? job.progress.of : job.progress.step;
}
