// 평가(8단계) · 실험 기록 도메인의 모양이에요. 이름은 API · DB 컬럼 그대로 써요.

import type { JobStatus } from '@/shared/ui';

export type Split = 'dev' | 'test' | 'general' | 'longform';

/** 채점 결과 한 줄이에요. env 가 빈 줄이 전체 CER, 아니면 녹음 환경별 CER 이에요. */
export interface Score
{
	id: number;
	job: number | null;
	/** 모델 폴더 경로나 허깅페이스 이름 (원본 모델). */
	model: string;
	model_version: number | null;
	evalset: string;
	split: Split;
	env: string;
	engine: string;
	cer: number;
	/** 부트스트랩 95% 범위의 아래 · 위. */
	low: number;
	high: number;
	clips: number;
}

/** 채점 작업 하나의 클립 하나 결과예요. ref · hyp 는 규칙서로 정규화한 글자예요. */
export interface ClipResult
{
	clip: string;
	env: string;
	ref: string;
	hyp: string;
	errors: number;
	chars: number;
}

/** 모델 버전이에요. 학습에서 바로 나온 것은 run · 실험 · 시드가 있고, 합치기 · 변환한 것은 parent 를 따라가요. */
export interface ModelVersion
{
	id: number;
	run: number | null;
	parent: number | null;
	/** lora · full · decoder · merged · ct2-int8 등. */
	kind: string;
	path: string;
	experiment: number | null;
	seed: number | null;
	/** 학습한 실험의 언어 코드 (실험에서 나오지 않은 모델은 null). */
	language: string | null;
}

/** 실험에서 부모와 다른 설정 하나예요. */
export interface Change
{
	key: string;
	a: unknown;
	b: unknown;
}

export interface Run
{
	id: number;
	seed: number;
	status: string;
}

export interface Experiment
{
	id: number;
	parent: number | null;
	changes: Change[];
	config: { base_model: string; method: string };
	dataset: string;
	evalset: string;
	rulebook: string;
	seeds: number[];
	runs: Run[];
	note: string;
	created: string;
	/** 만든 사람 이름 (계정 없는 모드면 null). */
	created_by: string | null;
}

/** 평가셋 정보예요. split 마다 클립 수가 있고, test 를 연 기록이 따로 있어요. */
export interface Evalset
{
	id: string;
	info: Partial<Record<Split, { clips: number }>>;
	test_access: { at: string; model: string }[];
}

/** 채점 작업 입력이에요 (POST /api/jobs, kind evaluate). */
export interface EvaluateRequest
{
	model: string;
	evalset: string;
	split: Split;
	rulebook: string;
	model_version?: number;
}

/** 채점 · 합치기 · 변환 작업이에요 (`GET /api/jobs`). */
export interface EvalJob
{
	id: number;
	kind: string;
	status: JobStatus;
	/** 채점이면 model(경로 · 허깅페이스 이름) · split · evalset, 합치기 · 변환이면 model_version. */
	input: { model?: string; split?: string; evalset?: string; model_version?: number };
	/** 채점: step 은 받아쓴 클립 수. */
	progress: { step: number; of: number; eta_s?: number } | null;
	error: string | null;
}

/** 평가셋 · 데이터셋 버전 목록의 한 줄이에요. */
export interface Version
{
	id: string;
	info: Evalset['info'];
}

/** 전사 규칙서 버전이에요. */
export interface Rulebook
{
	id: string;
	text: string;
}
