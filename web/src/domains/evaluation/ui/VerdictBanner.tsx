import './VerdictBanner.css';

import type { ReactElement, ReactNode } from 'react';

import { t } from '@/shared/i18n';

import type { Summary } from '../model/trust';

const ICONS: Record<Summary['tone'], ReactNode> = {
	success: <><circle cx="12" cy="12" r="9" /><path d="M8 12.5l2.7 2.7L16 9.8" /></>,
	warning: <><path d="M12 3l9.5 17h-19z" /><path d="M12 10v4M12 17.5v.5" /></>,
	neutral: <><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 7.5v.5" /></>,
};

interface VerdictBannerProps
{
	summary: Summary;
	/** 오른쪽에 둘 다음 할 일 (빠진 채점 줄 세우기 등). */
	action?: ReactNode;
}

/** 평가 화면 맨 위 한 줄 판정이에요. */
export function VerdictBanner({ summary, action }: VerdictBannerProps): ReactElement
{
	return (
		<section className={`verdict verdict--${summary.tone}`} aria-label={t('한 줄 판정', 'Verdict')}>
			<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
				{ICONS[summary.tone]}
			</svg>
			<div className="verdict__text">
				<p className="verdict__title">{summary.title}</p>
				<p className="verdict__detail">{summary.detail}</p>
			</div>
			{action}
		</section>
	);
}
