import { useEffect, useState } from 'react';

import { errorText } from '@/shared/api/http';

import { fetchEvalsets, fetchRulebooks } from '../api/evalApi';
import type { Rulebook, Version } from '../model/types';

/** 평가셋 · 규칙서 버전 목록이에요. 만든 뒤 바뀌지 않아서 한 번만 읽어요. */
export interface Versions
{
	evalsets: Version[];
	rulebooks: Rulebook[];
	error: string;
}

export function useVersions(): Versions
{
	const [versions, setVersions] = useState<Versions>({ evalsets: [], rulebooks: [], error: '' });
	useEffect(() =>
	{
		let alive = true;
		Promise.all([fetchEvalsets(), fetchRulebooks()])
			.then(([evalsets, rulebooks]) => alive && setVersions({ evalsets, rulebooks, error: '' }))
			.catch((e: unknown) =>
				alive && setVersions({ evalsets: [], rulebooks: [], error: errorText(e) }));
		return () =>
		{
			alive = false;
		};
	}, []);
	return versions;
}
