import { useEffect, useState } from 'react';

import { fetchJob, fetchMetrics, jobEventsUrl } from '../api/jobApi';
import type { Job, Progress } from '../model/types';

/** 고른 학습 작업을 SSE 로 따라가며, 알림이 올 때마다 작업과 진행 기록(그래프용)을 다시 읽어요. */
export function useLiveJob(jobId: number | null): { job: Job | null; rows: Progress[] }
{
	const [job, setJob] = useState<Job | null>(null);
	const [rows, setRows] = useState<Progress[]>([]);
	useEffect(() =>
	{
		if (jobId === null)
		{
			return undefined;
		}
		let alive = true;
		const refresh = (): void =>
		{
			void Promise.all([fetchJob(jobId), fetchMetrics(jobId)]).then(([next, history]) =>
			{
				if (alive)
				{
					setJob(next);
					setRows(history);
				}
			});
		};
		refresh();
		const events = new EventSource(jobEventsUrl(jobId));
		events.onmessage = refresh;
		// 작업이 끝나면 서버가 스트림을 닫아요. 브라우저가 다시 붙지 않게 닫아 둬요
		events.onerror = (): void => events.close();
		return () =>
		{
			alive = false;
			events.close();
		};
	}, [jobId]);
	return { job, rows };
}
