import './Field.css';

import type { ReactElement, ReactNode } from 'react';

export interface FieldProps
{
	label: string;
	/** 입력칸 · 고르기 요소 하나. */
	children: ReactElement;
	/** 입력칸 아래 짧은 도움말. */
	hint?: ReactNode;
	/** 이름과 입력칸을 한 줄에 놓아요. */
	inline?: boolean;
}

/** 이름(라벨) + 입력칸 + 도움말 묶음이에요. 라벨을 누르면 입력칸으로 가요. */
export function Field({ label, children, hint, inline = false }: FieldProps): ReactElement
{
	return (
		<label className={`field${inline ? ' field--inline' : ''}`}>
			<span className="field__label">{label}</span>
			{children}
			{hint && <span className="field__hint">{hint}</span>}
		</label>
	);
}
