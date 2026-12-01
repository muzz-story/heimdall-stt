import './CodeBlock.css';

import type { ReactElement } from 'react';

/** 설정 · 규칙서 원문 같은 코드를 어두운 상자에 그대로 보여줘요. */
export function CodeBlock({ children }: { children: string }): ReactElement
{
	return <pre className="code-block">{children}</pre>;
}
