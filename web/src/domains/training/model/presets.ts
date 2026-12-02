
import { t } from '@/shared/i18n';
// 실험 만들기 규칙이에요: 프리셋 → 학습 설정, 부모 실험과 바꾼 것 세기.

export type Method = 'full' | 'decoder' | 'lora';

/** 이 PC(RTX 4060)에서 학습할 수 있는 정도예요. 6단계 후보 표와 같은 값이에요. */
export type Fit = 'full' | 'partial' | 'cloud';

export interface Augment
{
	spec_augment: boolean;
	speed: [number, number] | null;
	noise: { dir: string; snr_db: [number, number]; prob: number } | null;
	phone: number;
}

/** config.yaml 중 화면이 정하는 값이에요. 데이터 경로 · 언어는 API 가 채워요. */
export interface Settings
{
	method: Method;
	epochs: number;
	learning_rate: number;
	warmup: number;
	batch_size: number;
	grad_accum: number;
	lora: { r: number; alpha: number; dropout: number; targets: string[] };
	augment: Augment;
}

export interface Preset
{
	method: Method;
	name: string;
	what: string;
	gain: string;
	memory: string;
	recommended: boolean;
	/** 프리셋을 고르면 바뀌는 값이에요. 에폭 · 증강은 그대로 둬요 (한 번에 하나만 바꾸게). */
	values: Pick<Settings, 'learning_rate' | 'batch_size' | 'grad_accum'>;
}

export const PRESETS: readonly Preset[] = [
	{
		method: 'decoder', name: t('가볍게', 'Light'), what: t('디코더만 학습', 'Decoder only'), recommended: false,
		gain: t('용어 · 숫자 표기 · 띄어쓰기가 좋아져요', 'Better terms, number notation and spacing'),
		memory: t('VRAM 가장 적게', 'Least VRAM'),
		values: { learning_rate: 1e-5, batch_size: 4, grad_accum: 4 },
	},
	{
		method: 'lora', name: t('균형', 'Balanced'), what: t('인코더 + 디코더 LoRA (r=16)', 'Encoder + decoder LoRA (r=16)'),
		recommended: true,
		gain: t('사투리 · 전화 음질까지 좋아져요', 'Improves dialects and phone audio too'),
		memory: t('turbo 는 이 PC 에서 빠듯해요', 'turbo is tight on this PC'),
		values: { learning_rate: 1e-4, batch_size: 1, grad_accum: 16 },
	},
	{
		method: 'full', name: t('최대', 'Full'), what: t('전체 학습', 'Full fine-tuning'), recommended: false,
		gain: t('가장 큰 개선, 데이터가 많을 때', 'Biggest gain, with plenty of data'),
		memory: t('small 까지만 이 PC 에서 돼요', 'Up to small on this PC'),
		values: { learning_rate: 1e-5, batch_size: 16, grad_accum: 1 },
	},
];

const NOISE: NonNullable<Augment['noise']> = { dir: 'noise', snr_db: [5, 20], prob: 0.5 };

/** 처음 만드는 실험의 설정이에요. 잡음은 noise/ 폴더에 wav 가 있어야 해서 꺼 둬요. */
export function defaultSettings(method: Method = 'lora'): Settings
{
	const preset = PRESETS.find((item) => item.method === method) ?? PRESETS[1];
	return {
		method,
		epochs: 3,
		warmup: 0.1,
		lora: { r: 16, alpha: 32, dropout: 0.05, targets: ['q_proj', 'k_proj', 'v_proj', 'out_proj'] },
		augment: { spec_augment: true, speed: [0.9, 1.1], noise: null, phone: 0 },
		learning_rate: 1e-5,
		batch_size: 1,
		grad_accum: 16,
		...preset?.values,
	};
}

/** 부모 실험 config 에서 화면이 정하는 값만 가져와요. 없는 값은 기본값이에요. */
export function fromConfig(config: Partial<Settings>): Settings
{
	const base = defaultSettings(config.method ?? 'lora');
	return {
		method: config.method ?? base.method,
		epochs: config.epochs ?? base.epochs,
		learning_rate: config.learning_rate ?? base.learning_rate,
		warmup: config.warmup ?? base.warmup,
		batch_size: config.batch_size ?? base.batch_size,
		grad_accum: config.grad_accum ?? base.grad_accum,
		lora: config.lora ?? base.lora,
		augment: config.augment ?? base.augment,
	};
}

/** 프리셋을 골라요. 학습 방식과 학습률 · 배치만 바뀌어요. */
export function applyPreset(settings: Settings, preset: Preset): Settings
{
	return { ...settings, method: preset.method, ...preset.values };
}

export type AugmentKey = 'spec_augment' | 'speed' | 'noise' | 'phone';

/** 증강 하나를 켜고 꺼요. 켤 때 값은 정해 둔 기본값이에요. */
export function toggleAugment(augment: Augment, key: AugmentKey, on: boolean): Augment
{
	const values: { [K in AugmentKey]: [Augment[K], Augment[K]] } = {
		spec_augment: [true, false],
		speed: [[0.9, 1.1], null],
		noise: [NOISE, null],
		phone: [0.2, 0],
	};
	return { ...augment, [key]: values[key][on ? 0 : 1] };
}

export function augmentOn(augment: Augment, key: AugmentKey): boolean
{
	return Boolean(augment[key]);
}

/** 이 PC 에서 이 방식으로 학습할 수 있는지예요. 전체 학습은 small 까지, large-v3 는 모두 클라우드예요. */
export function runsHere(fit: Fit, method: Method): boolean
{
	return method === 'full' ? fit === 'full' : fit !== 'cloud';
}

function flatten(value: unknown, prefix: string, out: Map<string, string>): void
{
	if (value !== null && typeof value === 'object' && !Array.isArray(value))
	{
		Object.entries(value).forEach(([key, item]) =>
			flatten(item, prefix ? `${prefix}.${key}` : key, out));
		return;
	}
	out.set(prefix, JSON.stringify(value));
}

/** 두 설정에서 값이 다른 키예요 (점으로 이은 이름, 가나다 순). API 의 바꾼 것 계산과 같은 방식이에요. */
export function changedKeys(a: object, b: object): string[]
{
	const [left, right] = [new Map<string, string>(), new Map<string, string>()];
	flatten(a, '', left);
	flatten(b, '', right);
	const keys = new Set([...left.keys(), ...right.keys()]);
	return [...keys].filter((key) => left.get(key) !== right.get(key)).sort();
}

/** "자동으로 정해진 설정" 칩 글이에요. */
export function settingChips(settings: Settings): string[]
{
	const { augment } = settings;
	return [
		'bf16',
		settings.method === 'lora' ? `LoRA r=${settings.lora.r}` : t(`${settings.method} 학습`, `${settings.method} training`),
		`batch ${settings.batch_size} × ${t('누적', 'accum')} ${settings.grad_accum}`,
		`lr ${settings.learning_rate}`,
		`epoch ${settings.epochs}`,
		...(augment.spec_augment ? ['SpecAugment'] : []),
		...(augment.speed ? [`${t('속도', 'speed')} ${augment.speed[0]}~${augment.speed[1]}`] : []),
		...(augment.noise ? [t('잡음 섞기', 'noise mix')] : []),
		...(augment.phone > 0 ? [`${t('전화 음질', 'phone quality')} ${augment.phone}`] : []),
	];
}
