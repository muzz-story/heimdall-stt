import './Checkbox.css';

import type { InputHTMLAttributes, ReactElement, ReactNode } from 'react';

export interface CheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'>
{
	label: ReactNode;
}

/** 글자까지 눌리는 체크박스예요. */
export function Checkbox({ label, ...props }: CheckboxProps): ReactElement
{
	return (
		<label className="checkbox">
			<input type="checkbox" {...props} />
			<span>{label}</span>
		</label>
	);
}
