import { useEffect, useState } from 'react';

import { logLines } from '../lib/jobLog';
import { api } from './http';

/** 도는 동안 로그를 다시 읽는 간격이에요. 모델을 올리거나 채점할 때는 진행 줄이 안 와서 따로 읽어요. */
const POLL_MS = 5000;

/** 작업 로그의 마지막 줄들이에요 (진행 JSON 줄 포함). */
export async function fetchJobLog(jobId: number): Promise<string[]>
{
	const { lines } = await api<{ lines: string[] }>(`/jobs/${jobId}/log?tail=300`);
	return lines;
}

/**
 * 작업 로그에서 사람이 볼 줄을 읽어요 (logLines). live(대기 · 진행 중)면 5초마다 다시 읽어요.
 * 작업이 바뀌면 화면 쪽에서 key 로 새로 그려요.
 * @param jobId 작업 id.
 * @param live 다시 읽을지.
 */
export function useJobLog(jobId: number, live: boolean): string[]
{
	const [lines, setLines] = useState<string[]>([]);
	useEffect(() =>
	{
		let alive = true;
		const refresh = (): void =>
		{
			fetchJobLog(jobId)
				.then((log) => alive && setLines(logLines(log)))
				.catch(() => undefined);
		};
		refresh();
		const timer = live ? window.setInterval(refresh, POLL_MS) : undefined;
		return () =>
		{
			alive = false;
			window.clearInterval(timer);
		};
	}, [jobId, live]);
	return lines;
}
