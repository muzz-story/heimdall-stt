// 7-1 클라우드 학습 패키지 규칙이에요. 화면 · API 와 상관없는 계산만 둬요.

import { t } from '@/shared/i18n';

import type { Job } from './types';

/** 묶기 전 미리보기예요 (GET /api/experiments/{id}/cloud-pack). */
export interface PackPreview
{
	experiment: number;
	seeds: number[];
	/** split(train · dev) → 넣을 클립 수. */
	clips: { train: number; dev: number };
	/** 출처 장부에서 외부 업로드를 막아 뺄 출처 → 클립 수. */
	dropped: Record<string, number>;
	audio_bytes: number;
	run_sh: string;
	config: string;
	readme: string;
}

/** 이 실험의 패키지 작업 (최근 것부터). */
export function packJobs(jobs: readonly Job[], experiment: number): Job[]
{
	return jobs.filter((job) => job.kind === 'cloud_pack' && job.input.experiment === experiment);
}

/**
 * 결과 가져오기 작업이에요. 풀기 전에는 어느 실험인지 몰라서, 끝난 것만 실험으로 걸러요.
 * 최근 5개까지예요.
 */
export function resultJobs(jobs: readonly Job[], experiment: number): Job[]
{
	return jobs
		.filter((job) => job.kind === 'cloud_result')
		.filter((job) => job.status !== 'done' || job.result?.experiment === experiment)
		.slice(0, 5);
}

/** 뺀 출처를 "aihub-call 1,200클립 · pub 3클립" 처럼 써요. 없으면 빈 글이에요. */
export function droppedText(dropped: Record<string, number>): string
{
	return Object.entries(dropped)
		.map(([source, count]) => `${source} ${t(`${count.toLocaleString()}클립`, `${count.toLocaleString()} clips`)}`)
		.join(' · ');
}

/** 패키지 파일 이름이에요 (작업 결과 경로의 마지막 부분). */
export function packFile(job: Job): string
{
	const done = job.result?.done;
	return typeof done === 'string' ? done.split('/').pop() ?? '' : '';
}

/** 가져온 시드 목록이에요: "seed 1 · 2". */
export function importedSeeds(job: Job): string
{
	const runs = job.result?.runs;
	if (!Array.isArray(runs))
	{
		return '';
	}
	return `seed ${runs.map((run: { seed: number }) => run.seed).join(' · ')}`;
}
