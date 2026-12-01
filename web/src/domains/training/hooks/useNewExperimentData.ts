import { useEffect, useState } from 'react';

import { errorText } from '@/shared/api/http';

import { fetchDatasets, fetchExperiments, fetchRulebookIds } from '../api/jobApi';
import type { DatasetVersion, ExperimentRecord } from '../model/types';

/** 새 실험 화면이 고를 것들이에요: 부모 실험 · 데이터셋 · 규칙서. */
export interface NewExperimentData
{
	experiments: ExperimentRecord[];
	datasets: DatasetVersion[];
	rulebooks: string[];
	loaded: boolean;
	error: string;
}

const EMPTY: NewExperimentData = {
	experiments: [],
	datasets: [],
	rulebooks: [],
	loaded: false,
	error: '',
};

/** 실험 · 데이터셋 · 규칙서 목록을 한 번 읽어요. */
export function useNewExperimentData(): NewExperimentData
{
	const [data, setData] = useState(EMPTY);
	useEffect(() =>
	{
		let alive = true;
		Promise.all([fetchExperiments(), fetchDatasets(), fetchRulebookIds()])
			.then(([experiments, datasets, rulebooks]) =>
				alive && setData({ experiments, datasets, rulebooks, loaded: true, error: '' }))
			.catch((e: unknown) =>
				alive && setData({ ...EMPTY, loaded: true, error: errorText(e) }));
		return () =>
		{
			alive = false;
		};
	}, []);
	return data;
}
