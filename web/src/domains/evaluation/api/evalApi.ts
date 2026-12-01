import { api } from '@/shared/api/http';

import type {
	Change,
	ClipResult,
	EvalJob,
	EvaluateRequest,
	Evalset,
	Experiment,
	ModelVersion,
	Rulebook,
	Score,
	Version,
} from '../model/types';
import type { Quantization } from '../model/deploy';

/** 이 화면에서 기다리는 작업 종류예요. 끝나면 점수 · 모델 버전이 새로 생겨요. */
const WATCHED = new Set(['evaluate', 'merge', 'convert']);

/** 실험 목록이에요 (최근 것부터, run 상태 포함). */
export function fetchExperiments(): Promise<Experiment[]>
{
	return api<Experiment[]>('/experiments');
}

/** 모델 버전 목록이에요 (최근 것부터). */
export function fetchModels(): Promise<ModelVersion[]>
{
	return api<ModelVersion[]>('/models');
}

/** 채점 결과예요 (최근 것부터 500개). */
export function fetchScores(): Promise<Score[]>
{
	return api<Score[]>('/scores');
}

/** 평가셋 정보와 test 를 연 기록이에요. */
export function fetchEvalset(name: string): Promise<Evalset>
{
	return api<Evalset>(`/evalsets/${encodeURIComponent(name)}`);
}

/** 채점 작업의 클립별 결과예요. 클립별 기록을 남기기 전 채점이면 빈 목록이에요. */
export function fetchClipResults(jobId: number): Promise<ClipResult[]>
{
	return api<ClipResult[]>(`/jobs/${jobId}/clips`);
}

/** 평가셋 버전 목록이에요 (이름 순). */
export function fetchEvalsets(): Promise<Version[]>
{
	return api<Version[]>('/evalsets');
}

/** 전사 규칙서 버전 목록이에요 (이름 순). */
export function fetchRulebooks(): Promise<Rulebook[]>
{
	return api<Rulebook[]>('/rulebooks');
}

/** 최근 채점 · 합치기 · 변환 작업이에요 (끝난 것 · 실패한 것 포함, 최근 것부터). */
export async function fetchEvalJobs(): Promise<EvalJob[]>
{
	const jobs = await api<EvalJob[]>('/jobs?limit=100');
	return jobs.filter((job) => WATCHED.has(job.kind));
}

/** 실패 · 중지된 작업을 같은 입력으로 다시 줄 세워요. */
export function retryJob(jobId: number): Promise<unknown>
{
	return api(`/jobs/${jobId}/retry`, { method: 'POST' });
}

/** 두 실험의 config 차이예요. */
export async function fetchDiff(a: number, b: number): Promise<Change[]>
{
	const body = await api<{ changes: Change[] }>(`/experiments/${a}/diff/${b}`);
	return body.changes;
}

/** dev · 일반 · 긴 파일 채점을 줄 세워요. test 는 openTest 로만 열어요. */
export function queueEvaluation(request: EvaluateRequest): Promise<unknown>
{
	return api('/jobs', { method: 'POST', body: JSON.stringify({ kind: 'evaluate', input: request }) });
}

/** test split 채점을 줄 세워요. 연 시각 · 모델이 평가셋의 열람 기록에 남아요. */
export function openTest(evalset: string, request: Omit<EvaluateRequest, 'evalset' | 'split'>): Promise<unknown>
{
	return api(`/evalsets/${encodeURIComponent(evalset)}/open-test`, {
		method: 'POST',
		body: JSON.stringify(request),
	});
}

/** LoRA 모델을 베이스에 합쳐요. */
export function mergeModel(modelId: number): Promise<unknown>
{
	return api(`/models/${modelId}/merge`, { method: 'POST' });
}

/** CT2 로 변환하고, 평가셋 · 규칙서를 주면 이어서 dev 채점을 해요. */
export function convertModel(
	modelId: number,
	target: { evalset: string; rulebook: string },
	quantization: Quantization = 'int8',
): Promise<unknown>
{
	return api(`/models/${modelId}/convert`, {
		method: 'POST',
		body: JSON.stringify({ quantization, evalset: target.evalset, rulebook: target.rulebook }),
	});
}
