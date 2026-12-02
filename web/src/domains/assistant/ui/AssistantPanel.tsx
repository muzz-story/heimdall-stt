import './AssistantPanel.css';

import { type FormEvent, type KeyboardEvent, type ReactElement, useState } from 'react';

import { t } from '@/shared/i18n';
import { Alert, Button } from '@/shared/ui';

import { type Assistant, useAssistant } from '../hooks/useAssistant';
import { kindLabel } from '../model/chat';
import type { Message, Plan, PlanState } from '../model/types';

interface PlanCardProps
{
	plan: Plan;
	state: PlanState;
	onApprove: () => void;
	onSkip: () => void;
}

/** 도우미의 실행 계획이에요. 승인해야 줄 서요. */
function PlanCard({ plan, state, onApprove, onSkip }: PlanCardProps): ReactElement
{
	return (
		<div className="assistant__plan">
			<span className="assistant__plan-label">{t('실행 계획 · 승인 필요', 'Plan · needs approval')}</span>
			<p><b>{kindLabel(plan.kind)}</b> · {plan.summary}</p>
			{state === 'open' && (
				<div className="assistant__plan-actions">
					<Button variant="primary" size="sm" onClick={onApprove}>{t('승인', 'Approve')}</Button>
					<Button size="sm" onClick={onSkip}>{t('안 할래요', 'Skip')}</Button>
				</div>
			)}
			{typeof state === 'number' && (
				<p className="muted">{t(`작업 #${state} 을 줄 세웠어요.`, `Queued job #${state}.`)}</p>
			)}
			{state === 'skipped' && <p className="muted">{t('하지 않기로 했어요.', 'Skipped.')}</p>}
		</div>
	);
}

interface BubbleProps
{
	message: Message;
	at: number;
	assistant: Assistant;
}

function Bubble({ message, at, assistant }: BubbleProps): ReactElement
{
	return (
		<li className={`assistant__bubble assistant__bubble--${message.role}`}>
			<p>{message.text}</p>
			{message.plans.map((plan, index) => (
				<PlanCard
					key={`${plan.kind}-${String(index)}`}
					plan={plan}
					state={message.states[index] ?? 'open'}
					onApprove={() => assistant.approve(at, index)}
					onSkip={() => assistant.skip(at, index)}
				/>
			))}
			{message.dropped.length > 0 && (
				<p className="muted">
					{t('형식이 맞지 않아 뺀 계획', 'Plans dropped for a bad format')}: {message.dropped.join(' · ')}
				</p>
			)}
		</li>
	);
}

function Composer({ assistant }: { assistant: Assistant }): ReactElement
{
	const [text, setText] = useState('');
	const ready = assistant.state?.ready ?? false;
	const submit = (event?: FormEvent): void =>
	{
		event?.preventDefault();
		if (text.trim() && ready && !assistant.busy)
		{
			assistant.send(text.trim());
			setText('');
		}
	};
	const keyDown = (event: KeyboardEvent<HTMLTextAreaElement>): void =>
	{
		// 한글 조합 중 Enter 는 글자 확정이라 보내지 않아요
		if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing)
		{
			submit(event);
		}
	};
	return (
		<form className="assistant__composer" onSubmit={submit}>
			<textarea
				aria-label={t('도우미에게 묻기', 'Ask the assistant')}
				placeholder={t('도우미에게 묻기 (Enter 보내기 · Shift+Enter 줄바꿈)', 'Ask the assistant (Enter sends · Shift+Enter new line)')}
				value={text}
				rows={2}
				maxLength={4000}
				disabled={!ready}
				onChange={(event) => setText(event.target.value)}
				onKeyDown={keyDown}
			/>
			<Button variant="primary" type="submit" disabled={!ready || assistant.busy || !text.trim()}>
				{t('보내기', 'Send')}
			</Button>
		</form>
	);
}

function Status({ assistant }: { assistant: Assistant }): ReactElement | null
{
	const { state } = assistant;
	if (!state)
	{
		return null;
	}
	const provider = state.providers.find((item) => item.id === state.provider);
	if (!state.ready)
	{
		return (
			<p className="muted">
				{provider?.label ?? state.provider}:{' '}
				{state.auth === 'oauth' ? provider?.oauth.detail : t('API 키가 없어요', 'no API key')}.{' '}
				{t(
					<><a href="#/settings">설정</a>에서 키를 넣거나 로그인하면 써요. 도우미 없이도 모든 단계는 버튼으로 돼요.</>,
					<>Add a key or sign in under <a href="#/settings">Settings</a> to use it. Every step also works with the buttons, without the assistant.</>,
				)}
			</p>
		);
	}
	return <p className="muted mono">{provider?.label} · {state.model}</p>;
}

/** 오른쪽 도우미 패널이에요: 대화 + 실행 계획 카드 + 입력칸. 음성 · 전사 글자는 보내지 않아요. */
export function AssistantPanel({ screen }: { screen: string }): ReactElement
{
	const assistant = useAssistant(screen);
	return (
		<section className="assistant" aria-label={t('STT 도우미', 'STT assistant')}>
			<header className="assistant__header">
				<h2>{t('STT 도우미', 'STT assistant')}</h2>
				<p className="muted">{t('계획을 보여주고, 승인하면 진행해요', 'Shows a plan and goes ahead once you approve')}</p>
				<Status assistant={assistant} />
			</header>
			<ol className="assistant__messages" aria-live="polite">
				{assistant.messages.map((message, index) => (
					<Bubble
						key={`${message.role}-${String(index)}`}
						message={message}
						at={index}
						assistant={assistant}
					/>
				))}
				{assistant.busy && (
					<li className="assistant__bubble assistant__bubble--assistant muted">{t('생각하는 중…', 'Thinking…')}</li>
				)}
			</ol>
			{assistant.error && <Alert>{assistant.error}</Alert>}
			<Composer assistant={assistant} />
		</section>
	);
}
