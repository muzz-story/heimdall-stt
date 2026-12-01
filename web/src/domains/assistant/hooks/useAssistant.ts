import { useCallback, useEffect, useState } from 'react';

import { errorText } from '@/shared/api/http';

import { approvePlan, fetchAssistant, sendChat } from '../api/assistantApi';
import { assistantMessage, settle, toTurns, userMessage } from '../model/chat';
import type { AssistantState, Message } from '../model/types';

/** 공급자에게 보내는 대화 줄 수 상한 (API 와 같아요). 넘으면 오래된 줄부터 빼요. */
const MAX_TURNS = 39;

export interface Assistant
{
	state: AssistantState | null;
	messages: Message[];
	busy: boolean;
	error: string;
	send: (text: string) => void;
	approve: (at: number, plan: number) => void;
	skip: (at: number, plan: number) => void;
}

/** 첫 줄이 사용자 줄이 되게 앞에서 잘라요. */
function recent(messages: readonly Message[]): Message[]
{
	const tail = messages.slice(-MAX_TURNS);
	const first = tail.findIndex((message) => message.role === 'user');
	return first < 0 ? [] : tail.slice(first);
}

/** 도우미 대화예요. 화면을 옮겨도 대화는 그대로 두고, 계획은 승인해야 줄 서요. */
export function useAssistant(screen: string): Assistant
{
	const [state, setState] = useState<AssistantState | null>(null);
	const [messages, setMessages] = useState<Message[]>([]);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState('');
	const reload = useCallback((): void =>
	{
		fetchAssistant().then(setState).catch((reason: unknown) => setError(errorText(reason)));
	}, []);
	// 설정 화면에서 공급자 · 키를 바꾸고 다른 화면으로 가면 다시 읽어요
	useEffect(() =>
	{
		reload();
	}, [reload, screen]);
	const send = useCallback((text: string): void =>
	{
		const next = [...messages, userMessage(text)];
		setMessages(next);
		setBusy(true);
		setError('');
		sendChat(toTurns(recent(next)), screen)
			.then((reply) => setMessages((old) => [...old, assistantMessage(reply)]))
			.catch((reason: unknown) => setError(errorText(reason)))
			.finally(() => setBusy(false));
	}, [messages, screen]);
	const approve = useCallback((at: number, plan: number): void =>
	{
		const chosen = messages[at]?.plans[plan];
		if (!chosen)
		{
			return;
		}
		setError('');
		approvePlan(chosen)
			.then(({ job }) => setMessages((old) => settle(old, at, plan, job)))
			.catch((reason: unknown) => setError(errorText(reason)));
	}, [messages]);
	const skip = useCallback((at: number, plan: number): void =>
	{
		setMessages((old) => settle(old, at, plan, 'skipped'));
	}, []);
	return { state, messages, busy, error, send, approve, skip };
}
