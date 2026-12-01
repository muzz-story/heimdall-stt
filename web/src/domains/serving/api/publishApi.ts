import { api } from '@/shared/api/http';

import type { ModelVersion, ReleaseJob, ReleasePreview } from '../model/publish';

/** 모델 버전 목록이에요 (최근 것부터). */
export function fetchModels(): Promise<ModelVersion[]>
{
	return api<ModelVersion[]>('/models');
}

/** 묶기 전 미리보기예요: 저장소 이름 · 모델 카드 · NOTICE · 파일 목록. */
export function fetchReleasePreview(model: number): Promise<ReleasePreview>
{
	return api<ReleasePreview>(`/models/${model}/publish`);
}

/** 공개 패키지 만들기 작업을 줄 세워요. */
export function makeRelease(model: number): Promise<{ job: number }>
{
	return api<{ job: number }>(`/models/${model}/publish`, { method: 'POST' });
}

/** 공개 패키지 작업이에요 (최근 것부터). */
export async function fetchReleaseJobs(): Promise<ReleaseJob[]>
{
	const jobs = await api<ReleaseJob[]>('/jobs?limit=200');
	return jobs.filter((job) => job.kind === 'publish_pack');
}

/** 만든 패키지를 내려받는 주소예요. 접속 토큰은 쿠키로 같이 가요. */
export function releaseUrl(job: number): string
{
	return `/api/publish-packs/${job}`;
}
