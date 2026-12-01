import { useEffect, useState } from 'react';

import { errorText } from '@/shared/api/http';

import { fetchClip } from '../api/clipApi';
import type { ClipDetail } from '../model/types';

/** 클립 하나를 읽어요. 클립이 바뀌면 부르는 쪽에서 key 로 새로 만들어요. */
export function useClipDetail(clipId: string): { clip: ClipDetail | null; error: string }
{
	const [clip, setClip] = useState<ClipDetail | null>(null);
	const [error, setError] = useState('');
	useEffect(() =>
	{
		let alive = true;
		fetchClip(clipId)
			.then((detail) => alive && setClip(detail))
			.catch((e: unknown) => alive && setError(errorText(e)));
		return () =>
		{
			alive = false;
		};
	}, [clipId]);
	return { clip, error };
}
