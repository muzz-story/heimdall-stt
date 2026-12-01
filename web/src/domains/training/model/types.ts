// 학습(7단계) 도메인의 모양이에요. 이름은 API · DB 컬럼 그대로 써요.

import type { JobStatus } from '@/shared/ui';

import type { Settings } from './presets';

export type { JobStatus };

/** 학습 프로세스가 JSON 한 줄씩 내는 진행 기록이에요. */
export interface Progress
{
	step: number;
	of: number;
	eta_s: number;
	vram_gb: number;
	epoch?: number;
	loss?: number;
	eval_cer?: number;
	eval_loss?: number;
}

export interface Job
{
	id: number;
	kind: string;
	input: Record<string, unknown>;
	resource: 'cpu' | 'gpu';
	status: JobStatus;
	progress: Progress | null;
	result: Record<string, unknown> | null;
	error: string | null;
	attempts: number;
	created: string;
	started: string | null;
	finished: string | null;
	/** 시작한 사람 이름 (계정 없는 모드면 null, 스크립트 토큰이면 'token'). */
	created_by: string | null;
}

export interface Experiment
{
	id: number;
	config: { base_model: string; method: string; batch_size: number; grad_accum: number };
	dataset: string;
	evalset: string;
	note: string;
}

/** 실험 목록의 한 줄이에요. config 는 config.yaml 전체예요. */
export interface ExperimentRecord
{
	id: number;
	config: Partial<Settings> & { base_model: string };
	dataset: string;
	evalset: string;
	rulebook: string;
	seeds: number[];
}

/** 데이터셋 버전이에요. info.evalset 은 만들 때 화자를 뺀 평가셋이에요. */
export interface DatasetVersion
{
	id: string;
	info: { evalset: string; clips: number; hours: number };
}
