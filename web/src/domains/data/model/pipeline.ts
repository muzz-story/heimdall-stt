// 전처리(3단계) · 평가셋(5단계) 모양과 규칙이에요. 이름은 API 응답 그대로 써요.

import { t } from '@/shared/i18n';

/** 표시(말 없음 · 잡음 · 겹침)가 붙은 클립이에요. */
export interface FlaggedClip
{
	id: string;
	clip: string;
	source: string;
	flags: string[];
	status: string;
	seconds: number;
}

/** 전처리 전후 양 · 설정 · 표시 붙은 클립이에요 (`GET /api/preprocess`). */
export interface PreprocessSummary
{
	before: { files: number; seconds: number };
	after: { clips: number; seconds: number };
	/** 표시 → 클립 수 (silence · noise · overlap). */
	flags: Record<string, number>;
	flagged: FlaggedClip[];
	settings: {
		sample_rate: number;
		max_clip_seconds: number;
		min_silence_ms: number;
		pad_ms: number;
		silence_seconds: [number, number];
	};
}

export const FLAG_LABELS: Record<string, string> = {
	silence: t('말 없음', 'No speech'),
	noise: t('잡음 심함', 'Heavy noise'),
	overlap: t('말 겹침', 'Overlapping speech'),
};

export interface PipelineStep
{
	title: string;
	desc: string;
}

/** 가져올 때 자동으로 하는 전처리 단계예요. 설정 값은 API 가 준 그대로 써요. */
export function pipelineSteps(summary: PreprocessSummary): PipelineStep[]
{
	const s = summary.settings;
	return [
		{
			title: t('형식 맞추기', 'Normalize format'),
			desc: t(
				`모든 형식을 ${s.sample_rate / 1000}kHz · 모노 wav 로 바꿔요 (스테레오는 합쳐요)`,
				`Every format becomes ${s.sample_rate / 1000} kHz mono wav (stereo is mixed down)`,
			),
		},
		{
			title: t('말소리 찾기 (VAD)', 'Find speech (VAD)'),
			desc: t(
				`${s.min_silence_ms / 1000}초 넘게 조용하면 끊고, 앞뒤로 ${s.pad_ms / 1000}초씩 여유를 남겨요`,
				`Cuts at silences over ${s.min_silence_ms / 1000} s and keeps ${s.pad_ms / 1000} s of margin on each side`,
			),
		},
		{
			title: t(`${s.max_clip_seconds}초 이하로 자르기`, `Cut to ${s.max_clip_seconds} s or less`),
			desc: t('Whisper 가 한 번에 듣는 길이에 맞춰 클립으로 나눠요', 'Splits into clips that fit what Whisper hears at once'),
		},
		{
			title: t('말 없음 클립', 'No-speech clips'),
			desc: t(
				`${s.silence_seconds[0]}~${s.silence_seconds[1]}초 쉼으로 빈 정답 클립을 조금 만들어 환각을 줄여요`,
				`A few empty-label clips from ${s.silence_seconds[0]}–${s.silence_seconds[1]} s pauses reduce hallucination`,
			),
		},
	];
}

/** 원본보다 줄어든 길이(초)예요. 무음을 잘라낸 만큼이에요. */
export function removedSeconds(summary: PreprocessSummary): number
{
	return Math.max(0, summary.before.seconds - summary.after.seconds);
}

/** 평가셋 split 하나의 미리보기예요 (`GET /api/evalsets/preview`). */
export interface SplitPreview
{
	clips: number;
	hours: number;
	speakers: number;
	/** 녹음 환경 → 클립 수. */
	envs: Record<string, number>;
}

export interface EvalsetPreview
{
	test: SplitPreview;
	dev: SplitPreview;
	general: SplitPreview;
	train: SplitPreview;
	longform: { audio: number };
}

/** 평가셋 비율 고르기예요. 전체 길이 중 평가셋 몫이고, dev · test 가 반씩 나눠요. */
export const RATIOS = [0.1, 0.15, 0.2] as const;

/** 버전 폴더 하나예요 (`GET /api/evalsets` · `/api/datasets`). */
export interface Version
{
	id: string;
	info: Record<string, unknown>;
}

/** 이 접두사(eval-v · data-v)로 아직 없는 다음 이름이에요. */
export function nextName(versions: readonly Version[], prefix: string): string
{
	const numbers = versions
		.map(({ id }) => (id.startsWith(prefix) ? Number(id.slice(prefix.length)) : NaN))
		.filter((n) => Number.isInteger(n));
	return `${prefix}${Math.max(0, ...numbers) + 1}`;
}

/** dev · test 의 녹음 환경별 클립 수예요. 환경이 빈 클립은 "(표시 없음)" 이에요. */
export function coverage(preview: EvalsetPreview): { env: string; dev: number; test: number }[]
{
	const envs = new Set([...Object.keys(preview.dev.envs), ...Object.keys(preview.test.envs)]);
	return [...envs].sort().map((env) => ({
		env: env || t('(표시 없음)', '(none)'),
		dev: preview.dev.envs[env] ?? 0,
		test: preview.test.envs[env] ?? 0,
	}));
}
