import { describe, expect, it } from 'vitest';

import { assistantMessage, kindLabel, settle, toTurns, userMessage } from './chat';
import type { ChatReply } from './types';

const REPLY: ChatReply = {
	text: '채점해 볼게요.',
	plans: [
		{ kind: 'evaluate', input: { split: 'dev' }, summary: 'small 을 dev 로 재요' },
		{ kind: 'convert', input: {}, summary: 'int8 로 바꿔요' },
	],
	dropped: [],
	provider: 'anthropic',
	model: 'claude-opus-5-5',
};

describe('assistant chat', () =>
{
	it('sends plans and what the user did with them back as text', () =>
	{
		let messages = [userMessage('재 줘'), assistantMessage(REPLY)];
		messages = settle(settle(messages, 1, 0, 12), 1, 1, 'skipped');
		expect(toTurns(messages)).toEqual([
			{ role: 'user', text: '재 줘' },
			{
				role: 'assistant',
				text: '채점해 볼게요.\n- [계획 evaluate] small 을 dev 로 재요 (승인 · 작업 #12 줄 섬)\n'
					+ '- [계획 convert] int8 로 바꿔요 (사용자가 안 하기로 함)',
			},
		]);
	});

	it('never sends an empty assistant line and names job kinds', () =>
	{
		expect(assistantMessage({ ...REPLY, text: ' ' }).text).toBe('이렇게 해 볼까요?');
		expect(assistantMessage({ ...REPLY, text: '', plans: [] }).text).toBe('(답이 비어 있어요)');
		expect(kindLabel('train')).toBe('학습');
		expect(kindLabel('other')).toBe('other');
	});
});
