
import { t } from '@/shared/i18n';
/** 모델 버전 한 줄이에요 (`GET /api/models`). */
export interface ModelVersion
{
	id: number;
	/** lora · full · decoder · merged · ct2-int8 등. */
	kind: string;
	run: number | null;
	parent: number | null;
	path: string;
	experiment: number | null;
	seed: number | null;
}

/** 공개 패키지 묶기 전 미리보기예요. */
export interface ReleasePreview
{
	model: number;
	/** 패키지 · 허깅페이스 저장소 이름. */
	name: string;
	/** 모델 카드 README.md. */
	card: string;
	notice: string;
	files: { name: string; bytes: number }[];
}

export type ReleaseStatus = 'queued' | 'running' | 'done' | 'failed' | 'canceled';

/** 공개 패키지 작업이에요. */
export interface ReleaseJob
{
	id: number;
	kind: string;
	status: ReleaseStatus;
	input: { model_version?: number };
	result: { done?: string; bytes?: number; name?: string } | null;
	error: string | null;
}

/** 묶을 수 있는 모델이에요: 학습 · 합치기 · 변환에서 나온 것 중 LoRA 어댑터가 아닌 것. CT2 가 먼저예요. */
export function publishable(models: readonly ModelVersion[]): ModelVersion[]
{
	const usable = models.filter((m) => m.kind !== 'lora' && (m.run !== null || m.parent !== null));
	const ct2 = (m: ModelVersion): number => (m.kind.startsWith('ct2') ? 0 : 1);
	return usable.sort((a, b) => ct2(a) - ct2(b) || b.id - a.id);
}

/** 모델 고르기에 쓰는 이름이에요: "#3 · ct2-float16 · job-11-ct2-float16". */
export function modelLabel(model: ModelVersion): string
{
	const folder = model.path.split('/').filter(Boolean).at(-1) ?? '';
	const seed = String(model.seed ?? '?');
	return `#${model.id} · ${model.kind} · ${folder === 'final' ? t(`시드 ${seed} 학습 결과`, `seed ${seed} training result`) : folder}`;
}

/** 이 모델로 만든 공개 패키지 작업이에요 (최근 것부터 3개). */
export function releaseJobs(jobs: readonly ReleaseJob[], model: number): ReleaseJob[]
{
	return jobs.filter((job) => job.kind === 'publish_pack' && job.input.model_version === model).slice(0, 3);
}
