import './Button.css';

import type { ButtonHTMLAttributes, ReactElement } from 'react';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement>
{
	/** primary = 주 버튼, secondary = 보조, danger = 중지 · test 열기처럼 되돌리기 어려운 일. */
	variant?: 'primary' | 'secondary' | 'danger';
	/** md = 높이 40 (기본), sm = 높이 36 (카드 안 작은 버튼). */
	size?: 'md' | 'sm';
}

/** 디자인 가이드의 버튼이에요. 주 · 보조 · 위험 세 가지예요. */
export function Button({
	variant = 'secondary',
	size = 'md',
	className = '',
	...props
}: ButtonProps): ReactElement
{
	const classes = `button button--${variant} button--${size} ${className}`;
	return <button type="button" className={classes} {...props} />;
}
