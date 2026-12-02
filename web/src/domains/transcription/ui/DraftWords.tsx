import './DraftWords.css';

import type { ReactElement, ReactNode } from 'react';

import { t } from '@/shared/i18n';
import { formatPercent } from '@/shared/lib/format';

import { isLowWord } from '../model/review';

/** AI 가 자신 없는 낱말 표시 (주황 밑줄). */
export function LowWord({ children, title }: { children: ReactNode; title?: string }): ReactElement
{
	return <mark className="low-word" title={title}>{children}</mark>;
}

/** AI 초안을 낱말마다 보여주고, 확률이 낮은 낱말에 밑줄을 쳐요. */
export function DraftWords({ words }: { words: [string, number][] }): ReactElement
{
	if (words.length === 0)
	{
		return <p className="muted">{t('[AI 초안 없음]', '[no AI draft]')}</p>;
	}
	return (
		<p className="draft-words">
			{words.map(([word, prob], index) => (
				<span key={index}>
					{isLowWord(prob)
						? <LowWord title={t(`확률 ${formatPercent(prob)}`, `probability ${formatPercent(prob)}`)}>{word}</LowWord>
						: word}
					{' '}
				</span>
			))}
		</p>
	);
}
