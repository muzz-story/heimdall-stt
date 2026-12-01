import { api } from '@/shared/api/http';

import type { CheckedKey, Key, LanguageSetting, ResetPreview } from '../model/types';

/** 키마다 넣었는지 읽어요. */
export function fetchKeys(): Promise<Key[]>
{
	return api<Key[]>('/settings/keys');
}

/** 키를 넣고 바로 확인해요. */
export function saveKey(name: string, value: string): Promise<CheckedKey>
{
	return api<CheckedKey>(`/settings/keys/${name}`, { method: 'PUT', body: JSON.stringify({ value }) });
}

/** 지금 쓰이는 값으로 다시 확인해요. */
export function checkKey(name: string): Promise<CheckedKey>
{
	return api<CheckedKey>(`/settings/keys/${name}/check`, { method: 'POST' });
}

/** 설정 화면에서 넣은 키를 지워요. */
export function deleteKey(name: string): Promise<Key>
{
	return api<Key>(`/settings/keys/${name}`, { method: 'DELETE' });
}

/** 처음부터 다시 하면 지워질 것을 읽어요. */
export function fetchReset(): Promise<ResetPreview>
{
	return api<ResetPreview>('/reset');
}

/** 데이터 · 기록 · 로그를 모두 지워요. 계정 · 설정은 남아요. */
export function resetAll(confirm: string): Promise<Omit<ResetPreview, 'blocked'>>
{
	return api('/reset', { method: 'POST', body: JSON.stringify({ confirm }) });
}

/** 스튜디오 언어와 고를 수 있는 언어를 읽어요. */
export function fetchLanguage(): Promise<LanguageSetting>
{
	return api<LanguageSetting>('/settings/language');
}

/** 스튜디오 언어를 바꿔요. 이미 만든 실험은 그대로예요. */
export function saveLanguage(language: string): Promise<LanguageSetting>
{
	return api<LanguageSetting>('/settings/language', { method: 'PUT', body: JSON.stringify({ language }) });
}
