import './DataTable.css';

import type { ReactElement, ReactNode } from 'react';

export interface DataTableProps
{
	/** 화면 읽기 프로그램이 읽는 표 이름. */
	label: string;
	/** `<thead>` · `<tbody>`. 숫자 칸에는 `data-table__num` 을 달아요. */
	children: ReactNode;
}

/** 디자인 가이드의 표예요. 좁은 화면에서는 표만 옆으로 스크롤해요. */
export function DataTable({ label, children }: DataTableProps): ReactElement
{
	return (
		<div className="data-table" role="region" aria-label={label} tabIndex={0}>
			<table className="data-table__table">{children}</table>
		</div>
	);
}
