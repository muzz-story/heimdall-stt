// 진행 기록(Progress 줄)에서 그래프 · 체크포인트 값을 뽑는 계산이에요.

import type { Progress } from './types';

export interface Point
{
	/** 스텝. */
	x: number;
	y: number;
}

/** 진행 기록에서 값 하나(손실 · dev CER)만 골라 스텝 순서의 점으로 만들어요. */
export function series(rows: readonly Progress[], key: 'loss' | 'eval_cer'): Point[]
{
	return rows.flatMap((row) =>
	{
		const value = row[key];
		return typeof value === 'number' ? [{ x: row.step, y: value }] : [];
	});
}

/** dev CER 이 가장 낮았던 평가 줄이에요. 학습이 끝나면 이 체크포인트가 final 이 돼요. */
export function bestEval(rows: readonly Progress[]): Progress | undefined
{
	return rows.reduce<Progress | undefined>(
		(best, row) => row.eval_cer !== undefined && (best?.eval_cer ?? Infinity) > row.eval_cer
			? row
			: best,
		undefined,
	);
}

export interface Checkpoint
{
	step: number;
	epoch?: number;
	cer: number;
	/** dev CER 이 가장 낮아서 final 로 남는 체크포인트. */
	best: boolean;
}

/** 에폭마다 채점한 체크포인트 목록이에요. */
export function checkpoints(rows: readonly Progress[]): Checkpoint[]
{
	const best = bestEval(rows);
	return rows.flatMap((row) => row.eval_cer === undefined
		? []
		: [{ step: row.step, epoch: row.epoch, cer: row.eval_cer, best: row === best }]);
}

/** 학습이 쓴 VRAM 최고치(GB)예요. */
export function peakVram(rows: readonly Progress[]): number
{
	return Math.max(0, ...rows.map((row) => row.vram_gb));
}
