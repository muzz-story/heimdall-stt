import { useCallback, useEffect, useState } from 'react';

import { errorText } from '@/shared/api/http';

import { fetchAudit } from '../api/auditApi';
import type { AuditRow } from '../model/audit';

/** 한 번에 읽는 줄 수 (API 와 같아요). */
const PAGE = 100;

export interface Audit
{
	rows: AuditRow[];
	error: string;
	/** 더 지난 기록이 있을 수 있어요. */
	more: boolean;
	loadMore: () => void;
	reload: () => void;
}

/** 감사 기록을 걸러 읽고, "더 보기" 로 지난 것을 이어 붙여요. 거르기가 바뀌면 처음부터 읽어요. */
export function useAudit(actor: string, failed: boolean): Audit
{
	const [rows, setRows] = useState<AuditRow[]>([]);
	const [error, setError] = useState('');
	const [more, setMore] = useState(false);
	const load = useCallback((before?: number) =>
	{
		fetchAudit({ before, actor: actor.trim() || undefined, failed })
			.then((page) =>
			{
				setRows((old) => (before === undefined ? page : [...old, ...page]));
				setMore(page.length === PAGE);
				setError('');
			})
			.catch((reason: unknown) => setError(errorText(reason)));
	}, [actor, failed]);
	useEffect(() => load(), [load]);
	return {
		rows,
		error,
		more,
		loadMore: () => load(rows.at(-1)?.id),
		reload: () => load(),
	};
}
