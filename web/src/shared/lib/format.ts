// 화면에 보이는 숫자 · 시간 모양을 한곳에서 정해요.

import { lang, t } from '../i18n';

/** 글자 오류율(0~1)을 "8.3%" 처럼 써요. */
export function formatPercent(rate: number): string
{
	return `${(rate * 100).toFixed(1)}%`;
}

/** 초를 "00:07.4" 처럼 분:초.소수 로 써요. */
export function formatClock(seconds: number): string
{
	const minutes = Math.floor(seconds / 60);
	const rest = (seconds - minutes * 60).toFixed(1).padStart(4, '0');
	return `${String(minutes).padStart(2, '0')}:${rest}`;
}

function formatDuration(seconds: number): string
{
	const minutes = Math.round(seconds / 60);
	if (minutes < 60)
	{
		return t(`${Math.max(minutes, 1)}분`, `${Math.max(minutes, 1)} min`);
	}
	const hours = Math.floor(minutes / 60);
	const [h, m] = [t(`${hours}시간`, `${hours} h`), t(`${minutes % 60}분`, `${minutes % 60} min`)];
	return minutes % 60 ? `${h} ${m}` : h;
}

/** 남은 초를 "예상 완료 오후 3:40 · 약 9분 남음" 처럼 써요. */
export function formatEta(etaSeconds: number, now: Date = new Date()): string
{
	if (etaSeconds < 60)
	{
		return t('곧 끝나요', 'Almost done');
	}
	const done = new Date(now.getTime() + etaSeconds * 1000);
	const hour = done.getHours();
	const minute = String(done.getMinutes()).padStart(2, '0');
	if (lang === 'en')
	{
		return `Done at ${hour % 12 || 12}:${minute} ${hour < 12 ? 'AM' : 'PM'} · about ${formatDuration(etaSeconds)} left`;
	}
	const clock = `${hour < 12 ? '오전' : '오후'} ${hour % 12 || 12}:${minute}`;
	return `예상 완료 ${clock} · 약 ${formatDuration(etaSeconds)} 남음`;
}

/** 두 CER 의 차이(0~1)를 "1.2%p" 처럼 부호 없이 써요. */
export function formatPoints(rate: number): string
{
	return `${(Math.abs(rate) * 100).toFixed(1)}%p`;
}

/** 나중 값 − 앞 값을 "+0.2%p" · "-3.5%p" · "±0.0%p" 처럼 부호를 붙여 써요. */
export function formatDelta(delta: number): string
{
	const text = formatPoints(delta);
	if (text === '0.0%p')
	{
		return `±${text}`;
	}
	return `${delta > 0 ? '+' : '-'}${text}`;
}

/** 바이트를 "1.2GB" · "340MB" · "12KB" 처럼 써요 (1000 단위). */
export function formatBytes(bytes: number): string
{
	const units: [number, string][] = [[1e9, 'GB'], [1e6, 'MB'], [1e3, 'KB']];
	const [size, unit] = units.find(([step]) => bytes >= step) ?? [1, 'B'];
	const value = bytes / size;
	return `${value < 10 && size > 1 ? value.toFixed(1) : Math.round(value)}${unit}`;
}
