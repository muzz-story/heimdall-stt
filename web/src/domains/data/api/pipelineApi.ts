import { api } from '@/shared/api/http';

import type { EvalsetPreview, PreprocessSummary, Version } from '../model/pipeline';
import type { ImportJob } from '../model/sources';

/** 전처리 전후 양 · 설정 · 표시 붙은 클립이에요. */
export function fetchPreprocess(): Promise<PreprocessSummary>
{
	return api<PreprocessSummary>('/preprocess');
}

/** 클립 상태별 수예요 (new · draft · confirmed · reviewed). */
export function fetchClipCounts(): Promise<Record<string, number>>
{
	return api<Record<string, number>>('/clips/counts');
}

/** 정답 없는(new) 클립에 AI 초안을 다는 작업을 줄 세워요 (GPU · large-v3). */
export function startDraft(): Promise<{ job: number }>
{
	return api<{ job: number }>('/jobs', { method: 'POST', body: JSON.stringify({ kind: 'draft', input: {} }) });
}

/** 이 종류의 작업이에요 (최근 것부터 5개). 결과 모양은 가져오기 작업과 같아요. */
export function fetchJobs(kinds: readonly string[]): Promise<ImportJob[]>
{
	const query = kinds.map((kind) => `kind=${kind}`).join('&');
	return api<ImportJob[]>(`/jobs?${query}&limit=5`);
}

/** 평가셋을 만들면 어떻게 나뉠지예요. 화자가 모자라면 이유를 담은 오류가 와요. */
export function fetchEvalsetPreview(
	ratio: number,
	general: readonly string[],
): Promise<EvalsetPreview>
{
	const half = ratio / 2;
	const params = new URLSearchParams({ test: String(half), dev: String(half) });
	general.forEach((source) => params.append('general', source));
	return api<EvalsetPreview>(`/evalsets/preview?${params.toString()}`);
}

/** 평가셋을 만들고 잠그는 작업을 줄 세워요. */
export function createEvalset(
	name: string,
	ratio: number,
	general: readonly string[],
): Promise<{ job: number }>
{
	const body = JSON.stringify({ name, test: ratio / 2, dev: ratio / 2, general });
	return api<{ job: number }>('/evalsets', { method: 'POST', body });
}

/** 평가셋의 화자 · 녹음을 뺀 학습 데이터셋을 만들고 잠그는 작업을 줄 세워요. */
export function createDataset(name: string, evalset: string): Promise<{ job: number }>
{
	return api<{ job: number }>('/datasets', { method: 'POST', body: JSON.stringify({ name, evalset }) });
}

/** 만든 평가셋 · 데이터셋 버전이에요. */
export async function fetchVersions(): Promise<{ evalsets: Version[]; datasets: Version[] }>
{
	const [evalsets, datasets] = await Promise.all([api<Version[]>('/evalsets'), api<Version[]>('/datasets')]);
	return { evalsets, datasets };
}

/** 실패 · 중지된 작업을 같은 입력으로 새로 줄 세워요 (이미 한 부분은 건너뛰어요). */
export function retryJob(id: number): Promise<{ job: number }>
{
	return api<{ job: number }>(`/jobs/${String(id)}/retry`, { method: 'POST' });
}

/** 실패 · 중지된 작업의 기록 · 로그를 지워요 (관리자나 시작한 사람). 가져온 데이터는 남아요. */
export function deleteJob(id: number): Promise<{ deleted: number }>
{
	return api<{ deleted: number }>(`/jobs/${String(id)}`, { method: 'DELETE' });
}
