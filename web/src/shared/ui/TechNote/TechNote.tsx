import './TechNote.css';

import type { ReactElement, ReactNode } from 'react';

import { t } from '../../i18n';

export interface TechNoteProps
{
	/** 질문형 제목 ("LoRA 가 뭐야?"). */
	title: string;
	children: ReactNode;
}

/** 전문 용어를 풀어 주는 접을 수 있는 기술 노트예요. 기본으로 펼쳐 둬요. */
export function TechNote({ title, children }: TechNoteProps): ReactElement
{
	return (
		<details className="tech-note" open>
			<summary className="tech-note__summary">
				<span className="tech-note__tag">{t('기술 노트', 'Tech note')}</span>
				{title}
			</summary>
			<div className="tech-note__body">{children}</div>
		</details>
	);
}

/** 기술 노트 여러 개를 칸 너비에 맞춰 나란히 놓아요. */
export function TechNoteGrid({ children }: { children: ReactNode }): ReactElement
{
	return <div className="tech-note-grid">{children}</div>;
}
