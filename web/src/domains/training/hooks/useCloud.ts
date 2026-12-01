import { useCallback, useEffect, useState } from 'react';

import { errorText } from '@/shared/api/http';

import { fetchCloudJobs, fetchPackPreview } from '../api/cloudApi';
import type { PackPreview } from '../model/cloud';
import { isActive } from '../model/job';
import type { Job } from '../model/types';

/** 묶거나 푸는 중에는 자주, 그 밖에는 가끔 작업을 다시 읽어요. */
const POLL_MS = { busy: 2000, idle: 10000 };

export interface CloudJobs
{
	jobs: Job[];
	error: string;
	/** 작업을 줄 세우고 목록을 바로 다시 읽어요. 실패하면 error 에 남겨요. */
	run: (action: () => Promise<unknown>) => void;
}

/** 패키지 · 결과 가져오기 작업을 따라가요. */
export function useCloudJobs(): CloudJobs
{
	const [jobs, setJobs] = useState<Job[]>([]);
	const [error, setError] = useState('');
	const busy = jobs.some((job) => isActive(job.status));
	const reload = useCallback((): Promise<void> => fetchCloudJobs().then(setJobs), []);
	useEffect(() =>
	{
		const refresh = (): void =>
		{
			reload().catch((reason: unknown) => setError(errorText(reason)));
		};
		refresh();
		const timer = window.setInterval(refresh, busy ? POLL_MS.busy : POLL_MS.idle);
		return () => window.clearInterval(timer);
	}, [busy, reload]);
	const run = useCallback((action: () => Promise<unknown>): void =>
	{
		setError('');
		action()
			.then(reload)
			.catch((reason: unknown) => setError(errorText(reason)));
	}, [reload]);
	return { jobs, error, run };
}

/** 실험 하나의 묶기 전 미리보기예요. */
export function usePackPreview(experimentId: number): { preview: PackPreview | null; error: string }
{
	const [preview, setPreview] = useState<PackPreview | null>(null);
	const [error, setError] = useState('');
	useEffect(() =>
	{
		let alive = true;
		fetchPackPreview(experimentId)
			.then((next) => alive && setPreview(next))
			.catch((reason: unknown) => alive && setError(errorText(reason)));
		return () =>
		{
			alive = false;
		};
	}, [experimentId]);
	return { preview, error };
}
