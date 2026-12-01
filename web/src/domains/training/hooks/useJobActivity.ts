import { useEffect, useState } from 'react';

import { useJobLog } from '@/shared/api/jobLog';

import { fetchGpu } from '../api/jobApi';
import type { GpuUsage } from '../model/activity';

/** 도는 동안 GPU 를 다시 읽는 간격이에요 (로그와 같아요). */
const POLL_MS = 5000;

export interface Activity
{
	/** 사람이 볼 로그 줄 (진행 JSON 줄 뺌). 마지막 줄이 지금 하는 일이에요. */
	lines: string[];
	/** 도는 동안만 채워요. */
	gpus: GpuUsage[];
}

/** GPU 의 지금 사용량이에요. active 일 때만 5초마다 읽고, 아니면 빈 목록이에요. */
function useGpu(active: boolean): GpuUsage[]
{
	const [gpus, setGpus] = useState<GpuUsage[]>([]);
	useEffect(() =>
	{
		if (!active)
		{
			return undefined;
		}
		let alive = true;
		const refresh = (): void =>
		{
			fetchGpu()
				.then((next) => alive && setGpus(next))
				.catch(() => undefined);
		};
		refresh();
		const timer = window.setInterval(refresh, POLL_MS);
		return () =>
		{
			alive = false;
			window.clearInterval(timer);
		};
	}, [active]);
	return active ? gpus : [];
}

/**
 * 학습 작업의 로그와 GPU 사용량이에요. 도는 동안(active)은 5초마다 다시 읽고, 끝난 작업은 로그만 한 번 읽어요.
 * @param jobId 작업 id.
 * @param active 대기 · 진행 중인지.
 */
export function useJobActivity(jobId: number, active: boolean): Activity
{
	return { lines: useJobLog(jobId, active), gpus: useGpu(active) };
}
