import { t } from '@/shared/i18n';

import type { ChatReply, Message, Plan, PlanState } from './types';

/** 작업 종류의 화면 이름이에요. 모르는 종류는 그대로 보여줘요. */
const KIND_LABELS: Record<string, string> = {
	import_hf: t('공개 데이터 가져오기', 'Import public data'),
	draft: t('AI 초안', 'AI drafts'),
	evalset: t('평가셋 만들기', 'Create eval set'),
	dataset: t('데이터셋 만들기', 'Create dataset'),
	bench: t('예상 시간 재기', 'Estimate time'),
	train: t('학습', 'Train'),
	evaluate: t('채점', 'Score'),
	merge: t('LoRA 합치기', 'Merge LoRA'),
	convert: t('CT2 변환', 'Convert to CT2'),
	cloud_pack: t('클라우드 패키지', 'Cloud package'),
	publish_pack: t('공개 패키지', 'Public package'),
};

export function kindLabel(kind: string): string
{
	return KIND_LABELS[kind] ?? kind;
}

/** 사용자 줄을 만들어요. */
export function userMessage(text: string): Message
{
	return { role: 'user', text, plans: [], states: [], dropped: [] };
}

/** 도우미 답을 대화 줄로 만들어요. 계획은 모두 아직 처리하지 않은 상태예요. */
export function assistantMessage(reply: ChatReply): Message
{
	const text = reply.text.trim()
		|| (reply.plans.length ? t('이렇게 해 볼까요?', 'Shall we do this?') : t('(답이 비어 있어요)', '(empty reply)'));
	return { role: 'assistant', text, plans: reply.plans, states: reply.plans.map(() => 'open'), dropped: reply.dropped };
}

function stateText(state: PlanState): string
{
	if (state === 'open')
	{
		return t('아직 안 정함', 'not decided yet');
	}
	return state === 'skipped'
		? t('사용자가 안 하기로 함', 'the user declined')
		: t(`승인 · 작업 #${state} 줄 섬`, `approved · job #${state} queued`);
}

function planLine(plan: Plan, state: PlanState): string
{
	return `- [${t('계획', 'plan')} ${plan.kind}] ${plan.summary} (${stateText(state)})`;
}

/**
 * 공급자에게 보낼 대화예요. 도우미 줄에는 낸 계획과 사용자의 처리를 글로 붙여서,
 * 다음 답이 무엇을 승인했는지 알게 해요.
 */
export function toTurns(messages: readonly Message[]): { role: Message['role']; text: string }[]
{
	return messages.map((message) =>
	{
		const lines = message.plans.map((plan, i) => planLine(plan, message.states[i] ?? 'open'));
		return { role: message.role, text: [message.text, ...lines].join('\n') };
	});
}

/** 계획 하나의 처리를 바꾼 새 대화예요. */
export function settle(
	messages: readonly Message[],
	at: number,
	plan: number,
	state: PlanState,
): Message[]
{
	return messages.map((message, index) =>
	{
		if (index !== at)
		{
			return message;
		}
		return { ...message, states: message.states.map((old, i) => (i === plan ? state : old)) };
	});
}
