import { api } from '@/shared/api/http';

import type { TranscriptUpdate } from '../model/review';
import type { ClipCounts, ClipDetail, ClipFilter, ClipPage, Rulebook } from '../model/types';

/** 클립 목록을 한 번에 불러오는 수. */
export const CLIP_PAGE_SIZE = 50;

/** 클립 목록 한 쪽을 읽어요. lowFirst 면 AI 가 자신 없는 클립부터 와요. */
export function fetchClips(filter: ClipFilter, lowFirst: boolean, offset: number): Promise<ClipPage>
{
	const params = new URLSearchParams({ limit: String(CLIP_PAGE_SIZE), offset: String(offset) });
	if (filter !== 'all')
	{
		params.set('status', filter);
	}
	if (lowFirst)
	{
		params.set('order', 'confidence');
	}
	return api<ClipPage>(`/clips?${params.toString()}`);
}

/** 클립 하나와 고친 이력을 읽어요. */
export function fetchClip(clipId: string): Promise<ClipDetail>
{
	return api<ClipDetail>(`/clips/${encodeURIComponent(clipId)}`);
}

/** 정답을 저장해요. API 가 고친 이력을 남겨요. */
export function saveTranscript(clipId: string, update: TranscriptUpdate): Promise<unknown>
{
	return api(`/clips/${encodeURIComponent(clipId)}/transcript`, {
		method: 'PUT',
		body: JSON.stringify(update),
	});
}

/** 클립 화자를 바꿔요. 이미 만든 평가셋 · 데이터셋에는 반영되지 않아요. */
export function saveSpeaker(clipId: string, speaker: string): Promise<unknown>
{
	return api(`/clips/${encodeURIComponent(clipId)}/speaker`, {
		method: 'PUT',
		body: JSON.stringify({ speaker }),
	});
}

/** 클립에 쓰인 화자 id 예요 (이름 순). */
export function fetchSpeakers(): Promise<string[]>
{
	return api<string[]>('/speakers');
}

/** 상태별 클립 수를 읽어요. */
export function fetchClipCounts(): Promise<ClipCounts>
{
	return api<ClipCounts>('/clips/counts');
}

/** 전사 규칙서 버전들을 읽어요 (오래된 것부터). */
export function fetchRulebooks(): Promise<Rulebook[]>
{
	return api<Rulebook[]>('/rulebooks');
}

/** 새 규칙서 버전을 저장해요. API 가 읽을 수 있는지 확인하고 잠가요 (같은 이름은 거절). */
export function saveRulebook(rulebook: Rulebook): Promise<unknown>
{
	return api('/rulebooks', { method: 'POST', body: JSON.stringify(rulebook) });
}

/** 클립 wav 주소예요. <audio> 가 바로 불러요. */
export function clipAudioUrl(clipId: string): string
{
	return `/api/clips/${encodeURIComponent(clipId)}/audio`;
}
