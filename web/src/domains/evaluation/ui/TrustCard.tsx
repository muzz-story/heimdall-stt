import './TrustCard.css';

import { type ReactElement, useState } from 'react';

import { t } from '@/shared/i18n';
import { formatPercent, formatPoints } from '@/shared/lib/format';
import { Badge, Button, Card } from '@/shared/ui';

import { halfWidth, type Measure } from '../model/scores';
import type { Check } from '../model/trust';

/** 판정 카드 4개예요. */
function CheckGrid({ checks }: { checks: readonly Check[] }): ReactElement
{
	return (
		<ul className="trust__checks">
			{checks.map((check) => (
				<li key={check.name} className="trust__check">
					<p className="trust__check-head">
						<span className="trust__check-name">{check.name}</span>
						<Badge tone={check.tone}>{check.state}</Badge>
					</p>
					<p className="mono">{check.value}</p>
					<p className="trust__check-desc">{check.desc}</p>
				</li>
			))}
		</ul>
	);
}

export interface TestLockProps
{
	/** 지금까지 test 를 연 횟수 (평가셋 열람 기록). */
	opened: number;
	/** test 점수 (시드 평균). 아직 안 열었으면 null. */
	test: Measure | null;
	/** test 로 채점할 시드 모델 수. 0 이면 열 수 없어요. */
	models: number;
	onOpen: () => void;
}

function lockText({ opened, test }: TestLockProps): string
{
	const count = opened > 0 ? t(` 지금까지 ${opened}번 열었어요.`, ` Opened ${opened} time(s) so far.`) : '';
	if (test)
	{
		return `test CER ${formatPercent(test.cer)} ±${formatPoints(halfWidth(test))}.${count}`;
	}
	return `${t('test 점수는 잠겨 있어요. 공개하거나 최종 결론을 낼 때만 여세요.', 'Test scores are locked. Open them only to publish or draw the final conclusion.')}${count}`;
}

/** test 잠금 줄이에요. 열기 전에 한 번 더 물어요. */
function TestLock(props: TestLockProps): ReactElement
{
	const [asking, setAsking] = useState(false);
	const open = (): void =>
	{
		setAsking(false);
		props.onOpen();
	};
	return (
		<div className="trust__lock">
			<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
				<rect x="5" y="11" width="14" height="10" rx="2" />
				<path d="M8 11V8a4 4 0 0 1 8 0v3" />
			</svg>
			{asking
				? (
					<>
						<span className="trust__lock-text" role="alert">
							{t(
								`test 를 열면 기록에 남고, 그 뒤에는 이 결과를 보고 모델을 고치지 않아요. 시드 모델 ${props.models}개를 채점해요.`,
								`Opening test is logged, and afterwards the model must not be tuned on this result. Scores ${props.models} seed model(s).`,
							)}
						</span>
						<Button variant="danger" onClick={open}>{t('열기', 'Open')}</Button>
						<Button onClick={() => setAsking(false)}>{t('취소', 'Cancel')}</Button>
					</>
				)
				: (
					<>
						<span className="trust__lock-text">{lockText(props)}</span>
						<Button variant="danger" disabled={props.models === 0} onClick={() => setAsking(true)}>
							{t('최종 채점 (test 열기)', 'Final score (open test)')}
						</Button>
					</>
				)}
		</div>
	);
}

interface TrustCardProps
{
	checks: readonly Check[];
	lock: TestLockProps;
}

/** "이 결과, 믿어도 돼요?" 카드예요: 판정 4개 + test 잠금. */
export function TrustCard({ checks, lock }: TrustCardProps): ReactElement
{
	return (
		<Card title={t('이 결과, 믿어도 돼요?', 'Can I trust this result?')}>
			<p className="trust__lead">{t('점수가 우연이나 시험지 맞춤이 아닌지 4가지로 확인해요', 'Four checks that the score isn\'t chance or fitted to the exam')}</p>
			<CheckGrid checks={checks} />
			<TestLock {...lock} />
		</Card>
	);
}
