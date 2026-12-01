import { useEffect, useState } from 'react';

import { fetchEvalset } from '../api/evalApi';
import type { Evalset, Score } from '../model/types';

/** 평가셋 정보예요. 점수가 다시 읽히면(test 를 연 뒤 등) 열람 기록도 다시 읽어요. */
export function useEvalset(name: string | undefined, scores: readonly Score[]): Evalset | null
{
	const [evalset, setEvalset] = useState<Evalset | null>(null);
	useEffect(() =>
	{
		let alive = true;
		if (name)
		{
			fetchEvalset(name)
				.then((found) => alive && setEvalset(found))
				.catch(() => alive && setEvalset(null));
		}
		return () =>
		{
			alive = false;
		};
	}, [name, scores]);
	return evalset?.id === name ? evalset : null;
}
