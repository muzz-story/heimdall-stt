import type { Env } from './types';

/** 학습 방법이 이 PC 에서 되는 정도예요: 지금 됨 · 다른 프로그램 VRAM 을 비우면 됨 · 클라우드. */
export type MethodFit = 'now' | 'tight' | 'cloud';

export interface MethodRow
{
	key: string;
	name: string;
	what: string;
	need_gb: number;
	fit: MethodFit;
}

/** 프리셋 키의 화면 이름이에요 (7단계 프리셋과 같은 이름, turbo 기준). */
const METHODS: [string, string, string][] = [
	['light', '가볍게', 'turbo 디코더만 학습'],
	['balanced', '균형', 'turbo 인코더 + 디코더 LoRA'],
	['max', '최대', 'turbo 전체 학습'],
];

/**
 * 첫 GPU 의 빈 메모리 · 전체 메모리로 학습 방법마다 되는지 정해요. GPU 가 없으면 모두 클라우드예요.
 * Apple GPU 는 fp32 로 학습해서 필요량에 memory_factor 를 곱해요.
 */
export function methodRows(env: Env): MethodRow[]
{
	const gpu = env.gpus[0];
	return METHODS.map(([key, name, what]) =>
	{
		const need = (env.preset_vram_gb[key] ?? Infinity) * (gpu?.memory_factor ?? 1);
		let fit: MethodFit = 'cloud';
		if (gpu && gpu.free_gb >= need)
		{
			fit = 'now';
		}
		else if (gpu && gpu.vram_gb >= need)
		{
			fit = 'tight';
		}
		return { key, name, what, need_gb: need, fit };
	});
}

/** 학습에 필요한 패키지예요. 하나라도 없으면 설치해야 해요. */
export const TRAIN_PACKAGES = ['torch', 'transformers', 'peft', 'bitsandbytes'] as const;

export interface CheckItem
{
	label: string;
	/** 다 됐는지. null 이면 선택 항목이에요. */
	done: boolean | null;
	detail: string;
}

function packagesDetail(env: Env): string
{
	const missing = TRAIN_PACKAGES.filter((name) => !env.packages[name]);
	if (missing.length)
	{
		return `없음: ${missing.join(' · ')}`;
	}
	return TRAIN_PACKAGES.map((name) => `${name} ${env.packages[name] ?? ''}`).join(' · ');
}

function osText(env: Env): string
{
	if (env.os === 'Darwin')
	{
		return 'Mac 에서 바로 돌아요';
	}
	return env.wsl ? 'WSL 에서 돌아요' : '리눅스에서 바로 돌아요';
}

/** 준비 체크리스트예요. 스튜디오가 읽은 값으로 다 됐는지 정해요. */
export function checklist(env: Env): CheckItem[]
{
	const gpu = env.gpus[0];
	const used = gpu ? Math.max(0, gpu.vram_gb - gpu.free_gb) : 0;
	const mac = env.os === 'Darwin';
	return [
		{
			label: mac ? 'Apple GPU (Metal)' : 'NVIDIA 드라이버',
			done: Boolean(gpu),
			detail: gpu ? `${gpu.kind === 'mps' ? '학습 · 초안은 mps' : '드라이버'} ${gpu.driver}` : 'GPU 를 찾지 못했어요',
		},
		{
			label: mac ? 'macOS' : 'WSL2 + Ubuntu',
			done: mac || env.wsl,
			detail: `${osText(env)} · Python ${env.python}`,
		},
		{
			label: '학습 패키지 (PyTorch · Transformers · PEFT · bitsandbytes)',
			done: TRAIN_PACKAGES.every((name) => env.packages[name]),
			detail: packagesDetail(env),
		},
		{
			label: '화면 출력을 내장 그래픽으로 옮기기',
			done: null,
			detail: gpu ? `지금 다른 프로그램이 VRAM ${used.toFixed(1)}GB 를 쓰고 있어요` : '선택',
		},
	];
}
