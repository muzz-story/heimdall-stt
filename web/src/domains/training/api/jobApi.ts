import { api } from '@/shared/api/http';

import type { GpuUsage } from '../model/activity';
import type { Settings } from '../model/presets';
import type { DatasetVersion, Experiment, ExperimentRecord, Job, Progress } from '../model/types';

/** 학습 작업 목록이에요 (최근 것부터). */
export async function fetchTrainJobs(): Promise<Job[]>
{
	const jobs = await api<Job[]>('/jobs?limit=200');
	return jobs.filter((job) => job.kind === 'train');
}

/** 작업 하나를 읽어요. */
export function fetchJob(jobId: number): Promise<Job>
{
	return api<Job>(`/jobs/${jobId}`);
}

/** 작업 로그의 진행 기록 줄들이에요 (그래프용). */
export function fetchMetrics(jobId: number): Promise<Progress[]>
{
	return api<Progress[]>(`/jobs/${jobId}/metrics`);
}

/** GPU 의 지금 사용률 · 메모리 · 온도예요. NVIDIA 가 없으면 빈 목록이에요. */
export function fetchGpu(): Promise<GpuUsage[]>
{
	return api<GpuUsage[]>('/gpu');
}

/** 작업을 멈춰요. 학습 프로세스가 바로 끝나고 GPU 메모리가 풀려요. */
export function cancelJob(jobId: number): Promise<unknown>
{
	return api(`/jobs/${jobId}/cancel`, { method: 'POST' });
}

/** 멈추거나 실패한 학습을 같은 실험 · 시드로 다시 줄 세워요. 마지막 체크포인트가 있으면 거기서 이어가요. */
export async function resumeTraining(job: Job): Promise<number>
{
	const body = { kind: 'train', input: { ...job.input, resume: true } };
	const created = await api<{ job: number }>('/jobs', { method: 'POST', body: JSON.stringify(body) });
	return created.job;
}

/** 실험 설정을 읽어요. */
export function fetchExperiment(experimentId: number): Promise<Experiment>
{
	return api<Experiment>(`/experiments/${experimentId}`);
}

/** 작업 상태가 바뀔 때마다 알려주는 SSE 주소예요. */
export function jobEventsUrl(jobId: number): string
{
	return `/api/jobs/${jobId}/events`;
}

/** 실험 목록이에요 (최근 것부터, 전체 config 포함). 새 실험의 부모로 골라요. */
export function fetchExperiments(): Promise<ExperimentRecord[]>
{
	return api<ExperimentRecord[]>('/experiments');
}

/** 데이터셋 버전이에요. 각 데이터셋은 만들 때 정한 평가셋과만 써요. */
export function fetchDatasets(): Promise<DatasetVersion[]>
{
	return api<DatasetVersion[]>('/datasets');
}

/** 전사 규칙서 버전 이름이에요. */
export async function fetchRulebookIds(): Promise<string[]>
{
	const rulebooks = await api<{ id: string }[]>('/rulebooks');
	return rulebooks.map((rulebook) => rulebook.id);
}

/** 새 실험 요청이에요 (POST /api/experiments). */
export interface NewExperiment
{
	base_model: string;
	method: Settings['method'];
	dataset: string;
	evalset: string;
	rulebook: string;
	seeds: number[];
	parent: number | null;
	settings: Omit<Settings, 'method'>;
	note: string;
}

/** 실험만 만들어요 (config.yaml · env.lock). 실험 id 를 돌려줘요. */
export async function createExperiment(request: NewExperiment): Promise<number>
{
	const { id } = await api<{ id: number }>('/experiments', {
		method: 'POST',
		body: JSON.stringify(request),
	});
	return id;
}

/** 실험을 만들고 시드마다 학습을 줄 세워요. 첫 학습 작업 id 를 돌려줘요. */
export async function createAndTrain(request: NewExperiment): Promise<number | undefined>
{
	const id = await createExperiment(request);
	const { jobs } = await api<{ jobs: number[] }>(`/experiments/${id}/train`, { method: 'POST' });
	return jobs[0];
}
