// 화면 언어(ko · en)예요. 문구는 쓰는 자리에 t('한국어', 'English') 로 두 언어를 나란히 적어요.
// 굵은 글씨처럼 태그가 섞인 문단은 t(<>…</>, <>…</>) 로 JSX 를 통째로 골라요.
// 언어를 바꾸면 페이지를 다시 불러와서, 모듈이 처음 읽힐 때 정한 문구(메뉴 · 표 머리 등)도 같이 바뀌어요.

import type { ReactNode } from 'react';

export type Lang = 'ko' | 'en';

const KEY = 'heimdall.lang';

function saved(): Lang
{
	try
	{
		return localStorage.getItem(KEY) === 'en' ? 'en' : 'ko';
	}
	catch
	{
		// 테스트(노드)처럼 저장소가 없으면 한국어예요
		return 'ko';
	}
}

/** 지금 화면 언어예요. 페이지를 불러올 때 한 번 정해져요. */
export const lang: Lang = saved();

/** 날짜 · 시각을 쓸 때의 지역 설정이에요. */
export const locale = lang === 'en' ? 'en-US' : 'ko-KR';

/** 지금 언어에 맞는 문구(글자나 JSX)를 골라요. */
export function t(ko: string, en: string): string;
export function t(ko: ReactNode, en: ReactNode): ReactNode;
export function t(ko: ReactNode, en: ReactNode): ReactNode
{
	return lang === 'en' ? en : ko;
}

/** 언어를 바꾸고 다시 불러와요. API 도 같은 언어로 답하게 쿠키에 남겨요. */
export function setLang(next: Lang): void
{
	localStorage.setItem(KEY, next);
	document.cookie = `heimdall_lang=${next}; path=/; max-age=31536000; samesite=lax`;
	window.location.reload();
}

/** 처음 불러올 때 문서 언어와 API 쿠키를 지금 언어에 맞춰요. */
export function applyLang(): void
{
	document.documentElement.lang = lang;
	document.cookie = `heimdall_lang=${lang}; path=/; max-age=31536000; samesite=lax`;
}
