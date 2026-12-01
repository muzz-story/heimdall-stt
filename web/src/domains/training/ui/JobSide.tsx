import './JobSide.css';

import type { ReactElement } from 'react';

import type { Env } from '@/domains/environment';
import { formatPercent } from '@/shared/lib/format';
import { ProgressBar } from '@/shared/ui';

import type { GpuUsage } from '../model/activity';
import { checkpoints, peakVram } from '../model/metrics';
import type { Progress } from '../model/types';

/** GPU 온도 · 전력을 한 줄로 써요. 못 잰 값은 빼요. */
function gpuExtra(gpu: GpuUsage): string
{
	const parts = [
		gpu.temperature_c === null ? '' : `${gpu.temperature_c.toFixed(0)}°C`,
		gpu.power_w === null ? '' : `${gpu.power_w.toFixed(0)} W`,
	];
	return parts.filter(Boolean).map((part) => ` · ${part}`).join('');
}

/** 도는 동안 GPU 의 지금 사용률 · 메모리(다른 프로그램 포함)예요. NVIDIA 가 없거나 끝난 작업이면 안 보여요. */
export function GpuNow({ gpus }: { gpus: GpuUsage[] }): ReactElement | null
{
	const gpu = gpus.at(0);
	if (!gpu)
	{
		return null;
	}
	const util = gpu.util ?? 0;
	const used = (gpu.memory_used_mb ?? 0) / 1024;
	const total = (gpu.memory_total_mb ?? 0) / 1024;
	return (
		<div className="job-side__block">
			<p className="job-side__head">
				<strong>GPU 지금</strong>
				<span className="mono">{util.toFixed(0)}%</span>
			</p>
			<ProgressBar value={util} max={100} label="GPU 사용률" />
			<p className="job-side__head">
				<span>메모리 (GPU 전체)</span>
				<span className="mono">{used.toFixed(1)} / {total.toFixed(1)} GB</span>
			</p>
			<ProgressBar value={used} max={total} label="GPU 메모리" tone={used > total * 0.9 ? 'warning' : 'success'} />
			<p className="job-side__hint">{gpu.name}{gpuExtra(gpu)} · 5초마다 다시 재요</p>
		</div>
	);
}

/** 학습이 쓴 VRAM 최고치를 GPU 전체와 견줘요. */
export function VramMeter({ rows, env }: { rows: Progress[]; env: Env | null }): ReactElement
{
	const used = peakVram(rows);
	const total = env?.gpus[0]?.vram_gb ?? 0;
	return (
		<div className="job-side__block">
			<p className="job-side__head">
				<strong>VRAM 최고치</strong>
				<span className="mono">{used.toFixed(1)} / {total ? total.toFixed(1) : '?'} GB</span>
			</p>
			<ProgressBar value={used} max={total} label="VRAM 최고치" tone={used > total * 0.9 ? 'warning' : 'success'} />
			<p className="job-side__hint">
				모자라면 배치를 반으로 줄이고 누적을 두 배로 해서 마지막 체크포인트부터 다시 해요.
			</p>
		</div>
	);
}

/** 에폭마다 dev 평가셋으로 채점한 체크포인트예요. 가장 낮은 CER 이 final 로 남아요. */
export function CheckpointList({ rows }: { rows: Progress[] }): ReactElement
{
	const points = checkpoints(rows);
	return (
		<div className="job-side__block">
			<p className="job-side__head"><strong>체크포인트</strong></p>
			{points.length === 0 && <p className="muted">[측정 후 표시] 에폭마다 dev 평가셋으로 채점해요.</p>}
			<ul className="job-side__list">
				{points.map((point) => (
					<li key={point.step} className={point.best ? 'job-side__best' : undefined}>
						<span className="mono">
							{point.epoch === undefined
								? `step ${point.step}`
								: `epoch ${point.epoch.toFixed(2)}`}
						</span>
						<span>
							CER {formatPercent(point.cer)}{point.best && ' · 최고 (final)'}
						</span>
					</li>
				))}
			</ul>
		</div>
	);
}
