import { useEffect, useState } from 'react';

import { fetchExperiment } from '../api/jobApi';
import type { Experiment } from '../model/types';

/** 작업의 실험 설정이에요. 작업이 바뀌면 부르는 쪽에서 key 로 새로 만들어요. */
export function useExperiment(experimentId: unknown): Experiment | null
{
	const [experiment, setExperiment] = useState<Experiment | null>(null);
	useEffect(() =>
	{
		if (typeof experimentId === 'number')
		{
			fetchExperiment(experimentId).then(setExperiment).catch(() => setExperiment(null));
		}
	}, [experimentId]);
	return experiment;
}
