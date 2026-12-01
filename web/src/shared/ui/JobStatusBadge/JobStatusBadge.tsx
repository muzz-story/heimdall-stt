import type { ReactElement } from 'react';

import { Badge, type Tone } from '../Badge/Badge';

/** 작업 큐(job 테이블)의 상태예요. 가져오기 · 학습 · 채점 작업이 같아요. */
export type JobStatus = 'queued' | 'running' | 'done' | 'failed' | 'canceled';

const LABELS: Record<JobStatus, [string, Tone]> = {
	queued: ['대기', 'neutral'],
	running: ['진행 중', 'primary'],
	done: ['완료', 'success'],
	failed: ['실패', 'warning'],
	canceled: ['중지됨', 'neutral'],
};

/** 작업 상태의 한국어 이름이에요. */
export function jobStatusLabel(status: JobStatus): string
{
	return LABELS[status][0];
}

/** 작업 상태를 정해진 글자와 색으로 보여줘요. */
export function JobStatusBadge({ status }: { status: JobStatus }): ReactElement
{
	const [label, tone] = LABELS[status];
	return <Badge tone={tone}>{label}</Badge>;
}
