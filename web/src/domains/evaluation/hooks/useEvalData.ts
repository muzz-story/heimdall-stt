import { useCallback, useEffect, useState } from 'react';

import { errorText } from '@/shared/api/http';

import { fetchEvalJobs, fetchExperiments, fetchModels, fetchScores } from '../api/evalApi';
import { isActiveJob } from '../model/jobs';
import type { EvalJob, Experiment, ModelVersion, Score } from '../model/types';

/** 평가 · 실험 기록 화면이 같이 쓰는 기록이에요. */
export interface EvalData
{
	experiments: Experiment[];
	models: ModelVersion[];
	scores: Score[];
	/** 최근 채점 · 합치기 · 변환 작업 (끝난 것 포함). */
	jobs: EvalJob[];
	/** 그중 대기 · 진행 중인 것. */
	pending: EvalJob[];
	loaded: boolean;
	error: string;
	/** 작업을 줄 세우는 요청을 보내고, 끝나면 기록을 다시 읽어요. 실패하면 error 에 남겨요. */
	run: (action: () => Promise<unknown>) => void;
}

type Records = Pick<EvalData, 'experiments' | 'models' | 'scores' | 'jobs' | 'loaded'>;

const EMPTY: Records = { experiments: [], models: [], scores: [], jobs: [], loaded: false };

/** 실험 · 모델 · 점수 · 도는 작업을 읽어요. 채점 · 변환이 도는 동안에는 몇 초마다 다시 읽어요. */
export function useEvalData(): EvalData
{
	const [records, setRecords] = useState<Records>(EMPTY);
	const [error, setError] = useState('');
	const [round, setRound] = useState(0);
	useEffect(() =>
	{
		let alive = true;
		Promise.all([fetchExperiments(), fetchModels(), fetchScores(), fetchEvalJobs()])
			.then(([experiments, models, scores, jobs]) =>
				alive && setRecords({ experiments, models, scores, jobs, loaded: true }))
			.catch((e: unknown) => alive && setError(errorText(e)));
		return () =>
		{
			alive = false;
		};
	}, [round]);
	// 작업이 끝나면 점수가 바로 보이게, 도는 동안만 다시 읽어요 (SSE 는 작업 하나씩이라 여러 개를 볼 때는 이게 단순해요)
	const pending = records.jobs.filter(isActiveJob);
	const busy = pending.length > 0;
	useEffect(() =>
	{
		if (!busy)
		{
			return undefined;
		}
		const timer = window.setInterval(() => setRound((n) => n + 1), 4000);
		return () => window.clearInterval(timer);
	}, [busy]);
	const run = useCallback((action: () => Promise<unknown>) =>
	{
		setError('');
		action()
			.then(() => setRound((n) => n + 1))
			.catch((e: unknown) => setError(errorText(e)));
	}, []);
	return { ...records, pending, error, run };
}
