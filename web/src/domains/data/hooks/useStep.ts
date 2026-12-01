import { useCallback, useEffect, useState } from 'react';

import { errorText } from '@/shared/api/http';

import { fetchJobs } from '../api/pipelineApi';
import type { ImportJob } from '../model/sources';

/** 작업이 도는 동안에는 자주, 그 밖에는 가끔 다시 읽어요. */
const POLL_MS = { busy: 2000, idle: 10000 };

export interface Step<T>
{
	data: T | null;
	jobs: ImportJob[];
	error: string;
	/** 요청을 보내고 바로 다시 읽어요. 실패하면 error 에 남기고 false 예요. */
	run: (action: () => Promise<unknown>) => Promise<boolean>;
}

/**
 * 단계 화면의 데이터와 그 단계 작업을 같이 읽어요. 작업이 끝나면 데이터도 바뀌어서 같이 다시 읽어요.
 * load · kinds 는 바뀌지 않는 값(모듈 상수)으로 넘겨요.
 */
export function useStep<T>(load: () => Promise<T>, kinds: readonly string[]): Step<T>
{
	const [data, setData] = useState<T | null>(null);
	const [jobs, setJobs] = useState<ImportJob[]>([]);
	const [error, setError] = useState('');
	const busy = jobs.some((job) => job.status === 'queued' || job.status === 'running');
	const reload = useCallback(async (): Promise<void> =>
	{
		const [next, recent] = await Promise.all([load(), fetchJobs(kinds)]);
		setData(next);
		setJobs(recent);
	}, [load, kinds]);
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
	const run = useCallback(async (action: () => Promise<unknown>): Promise<boolean> =>
	{
		setError('');
		try
		{
			await action();
			await reload();
			return true;
		}
		catch (reason: unknown)
		{
			setError(errorText(reason));
			return false;
		}
	}, [reload]);
	return { data, jobs, error, run };
}
