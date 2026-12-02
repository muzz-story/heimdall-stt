import { t } from '@/shared/i18n';

import type { AuthState } from './types';

/** 아이디 규칙이에요 (API 와 같아요): 영어 소문자 · 숫자로 시작하고 . _ - 를 넣어 2~32자. */
const NAME_RULE = /^[a-z0-9][a-z0-9._-]{1,31}$/;

/** 비밀번호 길이 범위예요 (API 와 같아요). */
export const MIN_PASSWORD = 10;
export const MAX_PASSWORD = 200;

/** 아이디가 규칙에 맞는지예요. */
export function validName(name: string): boolean
{
	return NAME_RULE.test(name);
}

/** 아이디 칸 아래 안내예요. 쓴 아이디가 규칙에 어긋나면 먼저 알려줘요. */
export function nameHint(name: string): string
{
	const rule = t(
		'영어 소문자 · 숫자 · . _ - 로 2~32자, 첫 글자는 영어 소문자나 숫자 (예: minsu)',
		'2–32 lowercase letters, digits, . _ -, starting with a letter or digit (e.g. minsu)',
	);
	return name && !validName(name) ? t(`아이디 모양이 맞지 않아요. ${rule}`, `That name doesn't fit. ${rule}`) : rule;
}

/** 새 비밀번호가 길이 범위 안인지예요. */
export function validPassword(password: string): boolean
{
	return password.length >= MIN_PASSWORD && password.length <= MAX_PASSWORD;
}

/** 새 비밀번호 칸 아래 안내예요. 짧거나 길면 지금 글자 수를 같이 알려줘요. */
export function passwordHint(password: string): string
{
	const range = `${String(MIN_PASSWORD)}~${String(MAX_PASSWORD)}`;
	const rule = t(`${range}자, 띄어쓰기 · 한글 · 기호 모두 돼요`, `${range} characters; spaces, any script and symbols are fine`);
	const now = String(password.length);
	return password && !validPassword(password)
		? t(`길이가 맞지 않아요 (지금 ${now}자). ${rule}`, `Wrong length (now ${now}). ${rule}`)
		: rule;
}

/** 비밀번호 확인 칸 아래 안내예요. */
export function confirmHint(password: string, again: string): string
{
	return again && again !== password
		? t('위 비밀번호와 달라요', 'Doesn\'t match the password above')
		: t('위 비밀번호를 한 번 더 넣어요', 'Enter the password above again');
}

/** 로그인 화면을 보여줘야 하는지예요: 로그인이 필요하거나, 다른 PC 인데 계정이 아직 없을 때. */
export function needsLogin(auth: AuthState | null, locked: boolean): boolean
{
	if (locked)
	{
		return true;
	}
	if (!auth)
	{
		return false;
	}
	return auth.has_users ? !auth.signed_in : !auth.local;
}

/** 사용자 · 키 · 도우미 설정을 바꿀 수 있는지예요. 계정이 없으면(이 PC 만 열림) 누구나예요. */
export function canAdmin(auth: AuthState | null): boolean
{
	return auth !== null && (!auth.has_users || auth.user?.role === 'admin');
}
