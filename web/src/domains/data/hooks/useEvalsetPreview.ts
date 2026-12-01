import { useEffect, useState } from 'react';

import { errorText } from '@/shared/api/http';

import { fetchEvalsetPreview } from '../api/pipelineApi';
import type { EvalsetPreview } from '../model/pipeline';

interface Loaded
{
	key: string;
	preview: EvalsetPreview | null;
	error: string;
}

/** 비율 · 일반 체크셋 출처를 바꿀 때마다 평가셋 나누기를 미리 봐요. version 이 바뀌어도 다시 읽어요. */
export function useEvalsetPreview(
	ratio: number,
	general: readonly string[],
	version: unknown,
): { preview: EvalsetPreview | null; error: string; loading: boolean }
{
	const key = `${String(ratio)}|${general.join(',')}`;
	const [loaded, setLoaded] = useState<Loaded>({ key: '', preview: null, error: '' });
	useEffect(() =>
	{
		let alive = true;
		const [ratioText = '', sources = ''] = key.split('|');
		fetchEvalsetPreview(Number(ratioText), sources ? sources.split(',') : [])
			.then((preview) => alive && setLoaded({ key, preview, error: '' }))
			.catch((reason: unknown) =>
				alive && setLoaded({ key, preview: null, error: errorText(reason) }));
		return () =>
		{
			alive = false;
		};
	}, [key, version]);
	// 고른 값이 바뀌면 새 답이 올 때까지 앞 값을 보여주지 않아요
	const current = loaded.key === key;
	return { preview: current ? loaded.preview : null, error: current ? loaded.error : '', loading: !current };
}
