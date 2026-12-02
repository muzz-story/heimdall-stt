import './GpuChip.css';

import type { ReactElement } from 'react';

import { t } from '@/shared/i18n';

import type { Env } from '../model/types';

/** 상단바의 GPU 칩이에요: 이름 · 전체 VRAM · 지금 빈 VRAM. */
export function GpuChip({ env }: { env: Env | null }): ReactElement
{
	const gpu = env?.gpus[0];
	const text = gpu
		? `${gpu.name} · ${gpu.vram_gb}GB · ${t(`빈 ${gpu.free_gb}GB`, `${gpu.free_gb}GB free`)}`
		: t('GPU 없음', 'No GPU');
	return <span className="gpu-chip">{env ? text : t('API 연결 중', 'Connecting to API')}</span>;
}
