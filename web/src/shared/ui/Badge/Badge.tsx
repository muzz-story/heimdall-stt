import './Badge.css';

import type { ReactElement, ReactNode } from 'react';

/** 상태색 짝 이름이에요 (디자인 가이드 1장 상태색). */
export type Tone = 'success' | 'warning' | 'neutral' | 'dev' | 'primary';

export interface BadgeProps
{
	tone?: Tone;
	children: ReactNode;
}

/** 상태색 짝(배경 + 진한 글자) 배지예요. 색만으로 뜻을 전하지 않게 항상 글자를 같이 써요. */
export function Badge({ tone = 'neutral', children }: BadgeProps): ReactElement
{
	return <span className={`badge badge--${tone}`}>{children}</span>;
}
