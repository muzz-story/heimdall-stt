import './ToggleChip.css';

import type { ReactElement, ReactNode } from 'react';

export interface ToggleChipProps
{
	pressed: boolean;
	onClick: () => void;
	children: ReactNode;
}

/** 눌림 상태가 있는 알약 모양 버튼이에요 (필터 · 재생 속도 · 반복). */
export function ToggleChip({ pressed, onClick, children }: ToggleChipProps): ReactElement
{
	return (
		<button
			type="button"
			className={`toggle-chip${pressed ? ' toggle-chip--on' : ''}`}
			aria-pressed={pressed}
			onClick={onClick}
		>
			{children}
		</button>
	);
}

/** 같은 뜻의 칩 · 체크박스를 한 줄로 묶어요. label 은 화면 읽기 프로그램이 읽어요. */
export function ChipGroup({ label, children }: { label: string; children: ReactNode }): ReactElement
{
	return <div className="chip-group" role="group" aria-label={label}>{children}</div>;
}
