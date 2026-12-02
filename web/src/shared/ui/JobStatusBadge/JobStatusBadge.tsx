import type { ReactElement } from 'react';

import { t } from '../../i18n';
import { Badge, type Tone } from '../Badge/Badge';

/** 작업 큐(job 테이블)의 상태예요. 가져오기 · 학습 · 채점 작업이 같아요. */
export type JobStatus = 'queued' | 'running' | 'done' | 'failed' | 'canceled';

const LABELS: Record<JobStatus, [string, Tone]> = {
	queued: [t('대기', 'Queued'), 'neutral'],
	running: [t('진행 중', 'Running'), 'primary'],
	done: [t('완료', 'Done'), 'success'],
	failed: [t('실패', 'Failed'), 'warning'],
	canceled: [t('중지됨', 'Stopped'), 'neutral'],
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
