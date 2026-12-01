import { api } from '@/shared/api/http';

import type { AuditRow } from '../model/audit';

export interface AuditQuery
{
	/** 이 id 보다 지난 것부터 (더 보기). */
	before?: number;
	/** 이 사람이 한 것만. */
	actor?: string;
	/** 실패(400 이상)만. */
	failed?: boolean;
}

/** 감사 기록을 최근 것부터 100줄 읽어요 (관리자만). */
export function fetchAudit(query: AuditQuery): Promise<AuditRow[]>
{
	const params = new URLSearchParams({ limit: '100' });
	if (query.before !== undefined)
	{
		params.set('before', String(query.before));
	}
	if (query.actor)
	{
		params.set('actor', query.actor);
	}
	if (query.failed)
	{
		params.set('failed', 'true');
	}
	return api<AuditRow[]>(`/audit?${params.toString()}`);
}
