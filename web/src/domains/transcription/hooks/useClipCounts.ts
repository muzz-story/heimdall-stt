import { useCallback, useEffect, useState } from 'react';

import { fetchClipCounts } from '../api/clipApi';
import type { ClipCounts } from '../model/types';

/** 상태별 클립 수예요. 정답을 저장한 뒤 refresh 로 다시 읽어요. */
export function useClipCounts(): { counts: ClipCounts; refresh: () => void }
{
	const [counts, setCounts] = useState<ClipCounts>({});
	const refresh = useCallback(() =>
	{
		fetchClipCounts().then(setCounts).catch(() => setCounts({}));
	}, []);
	useEffect(refresh, [refresh]);
	return { counts, refresh };
}
