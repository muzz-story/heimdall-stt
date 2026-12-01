import './Card.css';

import type { ReactElement, ReactNode } from 'react';

export interface CardProps
{
	title?: ReactNode;
	/** 제목 오른쪽에 둘 것 (배지 · 버튼 · 고르기). */
	aside?: ReactNode;
	children: ReactNode;
	className?: string;
	/** 제목이 없는 카드를 화면 읽기 프로그램에 알릴 이름. */
	label?: string;
}

/** 흰 배경 · 테두리 · 둥근 모서리 카드예요. 제목이 있으면 구역 제목(17px)으로 써요. */
export function Card({ title, aside, children, className = '', label }: CardProps): ReactElement
{
	return (
		<section className={`card ${className}`} aria-label={label}>
			{(title || aside) && (
				<header className="card__header">
					{title && <h2 className="card__title">{title}</h2>}
					{aside && <div className="card__aside">{aside}</div>}
				</header>
			)}
			{children}
		</section>
	);
}
