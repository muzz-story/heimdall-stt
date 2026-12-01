import './ProgressBar.css';

import type { ReactElement } from 'react';

export interface ProgressBarProps
{
	value: number;
	max: number;
	/** 화면 읽기 프로그램이 읽는 이름. */
	label: string;
	tone?: 'primary' | 'success' | 'warning';
}

/** 높이 8 진행 막대예요. 화면 읽기 프로그램에는 label 과 값을 알려줘요. */
export function ProgressBar({ value, max, label, tone = 'primary' }: ProgressBarProps): ReactElement
{
	const percent = max > 0 ? Math.min(100, (value / max) * 100) : 0;
	return (
		<div
			className="progress"
			role="progressbar"
			aria-label={label}
			aria-valuemin={0}
			aria-valuemax={max}
			aria-valuenow={value}
		>
			<div
				className={`progress__fill progress__fill--${tone}`}
				style={{ width: `${percent}%` }}
			/>
		</div>
	);
}
