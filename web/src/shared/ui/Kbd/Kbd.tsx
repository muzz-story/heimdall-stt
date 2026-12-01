import './Kbd.css';

import type { ReactElement } from 'react';

/** 키보드 키 하나를 보여줘요 ("Space", "Enter"). */
export function Kbd({ children }: { children: string }): ReactElement
{
	return <kbd className="kbd">{children}</kbd>;
}
