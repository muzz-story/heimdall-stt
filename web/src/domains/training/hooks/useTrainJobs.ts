import { useCallback, useState } from 'react';

import { fetchTrainJobs } from '../api/jobApi';
import type { Job } from '../model/types';

/** 학습 작업 목록이에요. 언제 다시 읽을지는 부르는 쪽이 reload 로 정해요. */
export function useTrainJobs(): { jobs: Job[]; reload: () => void }
{
	const [jobs, setJobs] = useState<Job[]>([]);
	const reload = useCallback(() =>
	{
		fetchTrainJobs().then(setJobs).catch(() => setJobs([]));
	}, []);
	return { jobs, reload };
}
