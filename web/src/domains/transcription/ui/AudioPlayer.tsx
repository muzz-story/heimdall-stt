import './AudioPlayer.css';

import { type ReactElement, type RefObject, type SyntheticEvent, useEffect, useState } from 'react';

import { t } from '@/shared/i18n';
import { formatClock } from '@/shared/lib/format';
import { ChipGroup, ToggleChip } from '@/shared/ui';

import { Waveform } from './Waveform';

const RATES = [0.75, 1];

/** 재생 중이면 멈추고, 멈춰 있으면 재생해요. */
export function togglePlay(element: HTMLAudioElement | null): void
{
	if (element)
	{
		void (element.paused ? element.play() : element.pause());
	}
}

function setPlayback(element: HTMLAudioElement | null, rate: number): void
{
	if (element)
	{
		element.playbackRate = rate;
	}
}

function PlayIcon({ playing }: { playing: boolean }): ReactElement
{
	return (
		<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
			{playing ? <path d="M7 5h4v14H7zM13 5h4v14h-4z" /> : <path d="M7 4l13 8-13 8z" />}
		</svg>
	);
}

interface AudioPlayerProps
{
	url: string;
	/** 단축키(Space)도 같은 audio 요소를 움직여요. */
	audio: RefObject<HTMLAudioElement | null>;
}

/** 파형 + 재생 버튼 + 시간 + 재생 속도 · 반복이에요. 소리는 숨긴 audio 요소가 내요. */
export function AudioPlayer({ url, audio }: AudioPlayerProps): ReactElement
{
	const [rate, setRate] = useState(1);
	const [loop, setLoop] = useState(false);
	const [playing, setPlaying] = useState(false);
	const [time, setTime] = useState({ now: 0, total: 0 });
	useEffect(() =>
	{
		setPlayback(audio.current, rate);
	}, [audio, rate]);

	const sync = (event: SyntheticEvent<HTMLAudioElement>): void =>
	{
		const element = event.currentTarget;
		setTime({ now: element.currentTime, total: element.duration || 0 });
	};

	return (
		<div className="audio-player">
			<Waveform url={url} audio={audio} />
			<div className="audio-player__controls">
				<button
					type="button"
					className="audio-player__play"
					aria-label={playing ? t('일시정지', 'Pause') : t('재생', 'Play')}
					onClick={() => togglePlay(audio.current)}
				>
					<PlayIcon playing={playing} />
				</button>
				<span className="audio-player__time mono">
					{formatClock(time.now)} / {formatClock(time.total)}
				</span>
				<ChipGroup label={t('재생 속도 · 반복', 'Speed · repeat')}>
					{RATES.map((value) => (
						<ToggleChip
							key={value}
							pressed={rate === value}
							onClick={() => setRate(value)}
						>
							{value}×
						</ToggleChip>
					))}
					<ToggleChip pressed={loop} onClick={() => setLoop(!loop)}>{t('반복', 'Repeat')}</ToggleChip>
				</ChipGroup>
			</div>
			<audio
				ref={audio}
				src={url}
				loop={loop}
				preload="auto"
				onPlay={() => setPlaying(true)}
				onPause={() => setPlaying(false)}
				onTimeUpdate={sync}
				onLoadedMetadata={sync}
			/>
		</div>
	);
}
