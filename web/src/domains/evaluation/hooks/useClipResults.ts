import { useEffect, useState } from 'react';

import { errorText } from '@/shared/api/http';

import { fetchClipResults } from '../api/evalApi';
import type { ClipResult } from '../model/types';

/** 두 채점 작업의 클립별 결과예요. 읽는 중이면 null 이에요. */
export interface ClipPair
{
	base: ClipResult[] | null;
	mine: ClipResult[] | null;
	error: string;
}

const LOADING: ClipPair = { base: null, mine: null, error: '' };

/** 원본 · 내 모델 채점 작업의 클립별 결과를 읽어요. 작업이 바뀌면 다시 읽어요. */
export function useClipResults(baseJob: number, mineJob: number): ClipPair
{
	const key = `${baseJob}-${mineJob}`;
	const [state, setState] = useState<ClipPair & { key: string }>({ ...LOADING, key: '' });
	useEffect(() =>
	{
		let alive = true;
		Promise.all([fetchClipResults(baseJob), fetchClipResults(mineJob)])
			.then(([base, mine]) => alive && setState({ key, base, mine, error: '' }))
			.catch((e: unknown) => alive && setState({ ...LOADING, key, error: errorText(e) }));
		return () =>
		{
			alive = false;
		};
	}, [baseJob, mineJob, key]);
	return state.key === key ? state : LOADING;
}
