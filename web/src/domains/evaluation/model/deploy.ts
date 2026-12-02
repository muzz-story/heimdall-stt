// 9단계 변환 · 배포 규칙이에요: 어떤 모델을 어떤 형식으로 바꾸고, 바꾼 모델을 어떻게 불러 쓰는지.

import { t } from '@/shared/i18n';

import type { Experiment, ModelVersion } from './types';

export type Quantization = 'int8' | 'int8_float16' | 'float16';

/** CT2 변환 형식이에요. device 는 faster-whisper 로 불러 쓸 때 장치예요. */
export interface Format
{
	quantization: Quantization;
	name: string;
	desc: string;
	device: 'cpu' | 'cuda';
}

export const FORMATS: readonly Format[] = [
	{
		quantization: 'int8', name: 'CPU · int8', device: 'cpu',
		desc: t('추천 · GPU 없는 PC · 서버에서 파일 전사', 'Recommended · file transcription on PCs and servers without a GPU'),
	},
	{
		quantization: 'int8_float16', name: 'GPU · int8 + fp16', device: 'cuda',
		desc: t('GPU 메모리를 아끼면서 빠르게', 'Fast while saving GPU memory'),
	},
	{
		quantization: 'float16', name: 'GPU · fp16', device: 'cuda',
		desc: t('가장 빠름 · 실시간 처리가 필요할 때', 'Fastest · for real-time work'),
	},
];

/** 학습에서 바로 나온 모델이에요 (최근 것부터). 변환 · 배포는 이 모델의 계보로 봐요. */
export function trainedModels(models: readonly ModelVersion[]): ModelVersion[]
{
	return models.filter((model) => model.run !== null);
}

/**
 * 변환할 모델이에요. LoRA 는 합친 모델이 있어야 해요 (없으면 undefined).
 * 변환 명령도 LoRA 를 합칠 수 있지만, 늘 같은 폴더(models/merged)에 덮어쓰고 모델 버전으로 남지 않아요.
 */
export function convertSource(
	root: ModelVersion,
	models: readonly ModelVersion[],
): ModelVersion | undefined
{
	if (root.kind !== 'lora')
	{
		return root;
	}
	return models.find((model) => model.parent === root.id && model.kind === 'merged');
}

/** 이 모델을 바로 변환한 CT2 모델이에요. */
export function converted(
	source: ModelVersion,
	models: readonly ModelVersion[],
	quantization: Quantization,
): ModelVersion | undefined
{
	const kind = `ct2-${quantization}`;
	return models.find((model) => model.parent === source.id && model.kind === kind);
}

/** 모델 버전이 나온 실험이에요. 합치기 · 변환한 모델은 parent 를 따라 학습 결과까지 올라가요. */
export function experimentOf(
	model: ModelVersion,
	models: readonly ModelVersion[],
	experiments: readonly Experiment[],
): Experiment | undefined
{
	let current: ModelVersion | undefined = model;
	while (current && current.experiment === null)
	{
		const parent: number | null = current.parent;
		current = models.find((other) => other.id === parent);
	}
	return experiments.find((experiment) => experiment.id === current?.experiment);
}

/** 변환한 모델을 faster-whisper 로 불러 받아쓰는 파이썬 코드예요. */
export function snippet(model: ModelVersion, format: Format): string
{
	const language = model.language ? `language='${model.language}', ` : '';
	return [
		'from faster_whisper import WhisperModel',
		'',
		'model = WhisperModel(',
		`    '${model.path}',`,
		`    device='${format.device}',`,
		`    compute_type='${format.quantization}',`,
		')',
		// 언어를 모르면 Whisper 가 첫 30초로 알아내게 비워요
		`segments, _ = model.transcribe('meeting.wav', ${language}vad_filter=True)`,
		"print(''.join(segment.text for segment in segments))",
	].join('\n');
}
