import { api } from '@/shared/api/http';

import type { AssistantState, ChatReply, Choice, Plan, ProviderId } from '../model/types';

/** 고른 공급자 · 모델과 공급자마다 키를 넣었는지 읽어요. */
export function fetchAssistant(): Promise<AssistantState>
{
	return api<AssistantState>('/assistant');
}

/** 공급자 · 모델 · 로그인 방법을 골라 저장해요. */
export function saveAssistant(choice: Choice): Promise<AssistantState>
{
	return api<AssistantState>('/assistant', { method: 'PUT', body: JSON.stringify(choice) });
}

/** ChatGPT 로그인을 시작하는 주소예요. 새 창에서 열면 OpenAI 로그인으로 넘어가요. */
export const CHATGPT_LOGIN_URL = '/api/assistant/openai/login';

/** ChatGPT 로그인을 끊어요 (토큰 취소 · 이 PC 에서 지우기). */
export function chatgptLogout(): Promise<unknown>
{
	return api<unknown>('/assistant/openai/logout', { method: 'POST' });
}

/** Claude(ant) · Gemini(gcloud) 로그인을 시작해요. 돌려받은 주소를 새 창으로 열어요. */
export function startCliLogin(provider: ProviderId): Promise<{ url: string }>
{
	return api<{ url: string }>(`/assistant/${provider}/login`, { method: 'POST' });
}

/** 브라우저에서 승인하고 받은 코드를 넘겨 로그인을 끝내요. */
export function sendLoginCode(provider: ProviderId, code: string): Promise<unknown>
{
	const body = JSON.stringify({ code });
	return api<unknown>(`/assistant/${provider}/login/code`, { method: 'POST', body });
}

/** 대화를 보내요. 스튜디오가 지금 상태(수 · 이름 · 점수)를 붙여 공급자에게 물어요. */
export function sendChat(
	messages: { role: string; text: string }[],
	screen: string,
): Promise<ChatReply>
{
	const body = JSON.stringify({ messages, screen });
	return api<ChatReply>('/assistant/chat', { method: 'POST', body });
}

/** 승인한 계획을 버튼과 같은 작업 API 로 줄 세워요. */
export function approvePlan(plan: Plan): Promise<{ job: number }>
{
	const body = JSON.stringify({ kind: plan.kind, input: plan.input });
	return api<{ job: number }>('/jobs', { method: 'POST', body });
}
