import './PageHeader.css';

import type { ReactElement, ReactNode } from 'react';

import { t } from '../../i18n';

export interface PageHeaderProps
{
	/** 파이프라인 단계 번호. 단계가 아닌 화면은 이름("연구 노트")을 써요. */
	step: number | string;
	title: string;
	/** "무엇을 하는지 + 몰라도 되는 방법" 한 문장. */
	children: ReactNode;
	/** 제목 오른쪽에 둘 것 (진행 요약 · 작업 고르기). */
	aside?: ReactNode;
}

/** 화면 맨 위: 단계 번호 → 제목 → 한 문장 설명이에요. */
export function PageHeader({ step, title, children, aside }: PageHeaderProps): ReactElement
{
	return (
		<header className="page-header">
			<div className="page-header__text">
				<p className="page-header__step">{typeof step === 'number' ? t(`${step}단계`, `Step ${step}`) : step}</p>
				<h1 className="page-header__title">{title}</h1>
				<p className="page-header__lead">{children}</p>
			</div>
			{aside && <div className="page-header__aside">{aside}</div>}
		</header>
	);
}
