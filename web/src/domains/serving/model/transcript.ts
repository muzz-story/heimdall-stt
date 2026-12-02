import { t } from '@/shared/i18n';

import type { Segment, ServeModel } from './types';

/** 화자 이름(SPEAKER_00 등)을 처음 나온 순서대로 화자 A · B · C … 로 바꿔요. */
export function speakerNames(segments: readonly Segment[]): Map<string, string>
{
	const names = new Map<string, string>();
	for (const { speaker } of segments)
	{
		if (speaker !== null && !names.has(speaker))
		{
			names.set(speaker, `${t('화자', 'Speaker')} ${String.fromCodePoint(65 + (names.size % 26))}`);
		}
	}
	return names;
}

function pad(value: number, width = 2): string
{
	return String(value).padStart(width, '0');
}

/** 초를 SRT 시간(00:01:02,345)으로 써요. */
export function srtTime(seconds: number): string
{
	const ms = Math.round(seconds * 1000);
	const hours = Math.floor(ms / 3_600_000);
	const minutes = Math.floor(ms / 60_000) % 60;
	const rest = Math.floor(ms / 1000) % 60;
	return `${pad(hours)}:${pad(minutes)}:${pad(rest)},${pad(ms % 1000, 3)}`;
}

function line(segment: Segment, names: Map<string, string>): string
{
	const name = segment.speaker === null ? undefined : names.get(segment.speaker);
	return name ? `${name}: ${segment.text}` : segment.text;
}

/** 구간마다 한 줄인 TXT 예요. 화자가 있으면 앞에 붙여요. */
export function toTxt(segments: readonly Segment[]): string
{
	const names = speakerNames(segments);
	return segments.map((segment) => line(segment, names)).join('\n') + '\n';
}

/** SRT 자막이에요. */
export function toSrt(segments: readonly Segment[]): string
{
	const names = speakerNames(segments);
	return segments
		.map((segment, i) =>
		{
			const time = `${srtTime(segment.start)} --> ${srtTime(segment.end)}`;
			return `${i + 1}\n${time}\n${line(segment, names)}\n`;
		})
		.join('\n');
}

/** 고른 모델이 목록에 있으면 그것, 없으면 서버의 기본 모델이에요. */
export function pickModel(models: readonly ServeModel[], picked: string): string
{
	if (models.some((model) => model.name === picked))
	{
		return picked;
	}
	return models.find((model) => model.default)?.name ?? '';
}
