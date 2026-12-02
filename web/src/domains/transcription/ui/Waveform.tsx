import { type MouseEvent, type ReactElement, type RefObject, useEffect, useRef, useState } from 'react';

import { t } from '@/shared/i18n';
import { cssVar } from '@/shared/lib/cssVar';

interface WaveformProps
{
	url: string;
	audio: RefObject<HTMLAudioElement | null>;
}

/** 칸마다 (가장 낮은 값, 가장 높은 값) 을 구해요. 칸이 소리보다 많아도 비지 않게 최소 1개씩 봐요. */
function peaks(samples: Float32Array, columns: number): [number, number][]
{
	const size = Math.max(1, Math.floor(samples.length / columns));
	return Array.from({ length: columns }, (_, column) =>
	{
		let low = 0;
		let high = 0;
		for (let i = column * size; i < Math.min(samples.length, (column + 1) * size); i++)
		{
			const value = samples[i] ?? 0;
			low = Math.min(low, value);
			high = Math.max(high, value);
		}
		return [low, high];
	});
}

function seek(element: HTMLAudioElement | null, fraction: number): void
{
	if (element && element.duration)
	{
		element.currentTime = fraction * element.duration;
	}
}

function draw(canvas: HTMLCanvasElement, bars: [number, number][], played: number): void
{
	const context = canvas.getContext('2d');
	if (!context)
	{
		return;
	}
	const { width, height } = canvas;
	const [done, rest] = [cssVar('--color-primary'), cssVar('--color-chart-baseline')];
	context.clearRect(0, 0, width, height);
	bars.forEach(([low, high], x) =>
	{
		context.fillStyle = x / bars.length < played ? done : rest;
		const top = ((1 - high) / 2) * height;
		context.fillRect(x, top, 1, Math.max(1, ((high - low) / 2) * height));
	});
}

/** 클립 파형을 그리고, 재생 위치를 칠하고, 누른 곳으로 옮겨요. 소리는 audio 요소가 내요. */
export function Waveform({ url, audio }: WaveformProps): ReactElement
{
	const canvas = useRef<HTMLCanvasElement>(null);
	const [bars, setBars] = useState<[number, number][]>([]);

	useEffect(() =>
	{
		let alive = true;
		const context = new AudioContext();
		fetch(url)
			.then((response) => response.arrayBuffer())
			.then((data) => context.decodeAudioData(data))
			.then((buffer) =>
			{
				const width = canvas.current?.width ?? 600;
				if (alive)
				{
					setBars(peaks(buffer.getChannelData(0), width));
				}
			})
			.catch(() => alive && setBars([]))
			.finally(() => void context.close());
		return () =>
		{
			alive = false;
		};
	}, [url]);

	useEffect(() =>
	{
		let frame = 0;
		const tick = (): void =>
		{
			const element = audio.current;
			const played = element && element.duration ? element.currentTime / element.duration : 0;
			if (canvas.current)
			{
				draw(canvas.current, bars, played);
			}
			frame = requestAnimationFrame(tick);
		};
		tick();
		return () => cancelAnimationFrame(frame);
	}, [bars, audio]);

	const onClick = (event: MouseEvent<HTMLCanvasElement>): void =>
	{
		const box = event.currentTarget.getBoundingClientRect();
		seek(audio.current, (event.clientX - box.left) / box.width);
	};

	return (
		<canvas
			ref={canvas}
			className="waveform"
			width={1200}
			height={88}
			onClick={onClick}
			aria-label={t('파형. 누르면 그 위치로 옮겨요', 'Waveform. Click to jump there')}
		/>
	);
}
