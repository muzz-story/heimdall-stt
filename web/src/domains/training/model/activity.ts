// 학습 중 GPU 사용량의 모양이에요 (`GET /api/gpu`).

/** GPU 하나의 지금 사용량이에요 (nvidia-smi). 못 잰 값은 null 이에요. */
export interface GpuUsage
{
	name: string;
	/** 사용률 %. */
	util: number | null;
	memory_used_mb: number | null;
	memory_total_mb: number | null;
	temperature_c: number | null;
	/** WSL 에서는 대개 못 재요. */
	power_w: number | null;
}
