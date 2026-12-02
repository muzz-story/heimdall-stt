import type { ReactElement } from 'react';

import { t } from '@/shared/i18n';

import type { Manual } from '../help/manual';

interface HelpPanelProps
{
	manual: Manual;
	onClose: () => void;
}

/** 지금 화면의 사용 설명 패널이에요 (상단바 "사용 설명" 으로 열고 닫아요). */
export function HelpPanel({ manual, onClose }: HelpPanelProps): ReactElement
{
	return (
		<aside className="help-panel" aria-label={t('사용 설명', 'Help')}>
			<header className="help-panel__header">
				<div>
					<p className="help-panel__eyebrow">{t('사용 설명', 'Help')}</p>
					<h2 className="help-panel__title">{manual.title}</h2>
				</div>
				<button
					type="button"
					className="help-panel__close"
					onClick={onClose}
					aria-label={t('사용 설명 닫기', 'Close help')}
				>
					{t('닫기', 'Close')}
				</button>
			</header>
			<p className="help-panel__summary">{manual.summary}</p>
			<section aria-label={t('이렇게 써요', 'How to use it')}>
				<h3>{t('이렇게 써요', 'How to use it')}</h3>
				<ol className="help-panel__steps">
					{manual.steps.map((step) => <li key={step}>{step}</li>)}
				</ol>
			</section>
			<section aria-label={t('알아 두면 좋아요', 'Good to know')}>
				<h3>{t('알아 두면 좋아요', 'Good to know')}</h3>
				<ul className="help-panel__list">
					{manual.tips.map((tip) => <li key={tip}>{tip}</li>)}
				</ul>
			</section>
			{manual.cautions && (
				<section className="help-panel__cautions" aria-label={t('꼭 지켜요', 'Always')}>
					<h3>{t('꼭 지켜요', 'Always')}</h3>
					<ul className="help-panel__list">
						{manual.cautions.map((caution) => <li key={caution}>{caution}</li>)}
					</ul>
				</section>
			)}
		</aside>
	);
}
