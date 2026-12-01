import { api } from '@/shared/api/http';

import type { PackPreview } from '../model/cloud';
import type { Job } from '../model/types';

/** 묶기 전 미리보기예요: 넣을 클립 · 뺄 출처 · 음성 크기 · run.sh · config.yaml. */
export function fetchPackPreview(experimentId: number): Promise<PackPreview>
{
	return api<PackPreview>(`/experiments/${experimentId}/cloud-pack`);
}

/** 패키지 만들기 작업을 줄 세워요. audio 가 false 면 음성은 클라우드에 직접 올려요. */
export function makePack(experimentId: number, audio: boolean): Promise<{ job: number }>
{
	const body = JSON.stringify({ audio });
	return api<{ job: number }>(`/experiments/${experimentId}/cloud-pack`, { method: 'POST', body });
}

/** 클라우드에서 받은 result.tgz 를 올리고 가져오기 작업을 줄 세워요. */
export function uploadResult(file: File): Promise<{ job: number }>
{
	const body = new FormData();
	body.append('file', file);
	return api<{ job: number }>('/cloud-results', { method: 'POST', body });
}

/** 패키지 · 결과 가져오기 작업이에요 (최근 것부터). */
export async function fetchCloudJobs(): Promise<Job[]>
{
	const jobs = await api<Job[]>('/jobs?limit=200');
	return jobs.filter((job) => job.kind === 'cloud_pack' || job.kind === 'cloud_result');
}

/** 만든 패키지를 내려받는 주소예요. 접속 토큰은 쿠키로 같이 가요. */
export function packUrl(jobId: number): string
{
	return `/api/cloud-packs/${jobId}`;
}
