import { useCallback, useEffect, useState } from 'react';

import { fetchClips } from '../api/clipApi';
import type { Clip, ClipFilter, ClipPage } from '../model/types';

const EMPTY: ClipPage = { total: 0, clips: [] };

/** 필터에 맞는 클립 목록이에요. 더 불러오기와, 저장한 클립을 제자리에서 바꾸기를 같이 줘요. */
export function useClips(filter: ClipFilter, lowFirst: boolean): {
	page: ClipPage;
	more: () => void;
	replace: (clip: Clip) => void;
}
{
	const [page, setPage] = useState<ClipPage>(EMPTY);
	const load = useCallback(
		(offset: number) => fetchClips(filter, lowFirst, offset),
		[filter, lowFirst],
	);

	useEffect(() =>
	{
		load(0).then(setPage).catch(() => setPage(EMPTY));
	}, [load]);

	const more = (): void =>
	{
		void load(page.clips.length).then((next) =>
		{
			setPage({ total: next.total, clips: [...page.clips, ...next.clips] });
		});
	};
	// 확정해도 목록에서 빼지 않아요. 지금 보던 자리(번호)가 그대로여야 다음 클립으로 넘어가요
	const replace = (clip: Clip): void =>
	{
		setPage({ ...page, clips: page.clips.map((item) => item.id === clip.id ? clip : item) });
	};
	return { page, more, replace };
}
