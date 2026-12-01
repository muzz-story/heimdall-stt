import './Alert.css';

import type { ReactElement, ReactNode } from 'react';

export interface AlertProps
{
	/** error = 실패 · 오류 (주황), info = 알려 둘 것 (파랑). */
	tone?: 'error' | 'info';
	children: ReactNode;
}

/** 오류 · 알림 한 줄이에요. 오류는 화면 읽기 프로그램이 바로 읽어요. */
export function Alert({ tone = 'error', children }: AlertProps): ReactElement
{
	return (
		<p className={`alert alert--${tone}`} role={tone === 'error' ? 'alert' : undefined}>
			{children}
		</p>
	);
}
