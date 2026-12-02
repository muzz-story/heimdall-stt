import type { ReactElement, ReactNode } from 'react';

import { t } from '@/shared/i18n';

import { type Route, STEPS } from '../routes';

/** 단계 메뉴 아래 바로가기예요 (이름 · 아이콘 · 주소). 화면이 생기면 주소를 달아요. */
const EXTRAS: [string, ReactNode, Route?][] = [
	[t('데이터 출처 장부', 'Data sources'), <path key="d" d="M5 4h11l3 3v13H5zM8 10h8M8 14h8M8 18h5" />, 'import'],
	[t('실험 기록', 'Experiments'), <path key="e" d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 1.8 3h10.4a2 2 0 0 0 1.8-3l-5-9V3M7.5 15h9" />, 'experiments'],
	[t('설정', 'Settings'), (
		<g key="s">
			<circle cx="12" cy="12" r="3" />
			<path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1" />
		</g>
	), 'settings'],
	[t('시스템 기록', 'System log'), <path key="l" d="M6 3h9l4 4v14H6zM9 9h7M9 13h7M9 17h4M4 7v14h2" />, 'logs'],
];

function Later(): ReactElement
{
	return <span className="step-menu__later">{t('준비 중', 'Coming soon')}</span>;
}

interface ExtraProps
{
	label: string;
	icon: ReactNode;
	target: Route | undefined;
	route: Route;
}

/** 바로가기 하나예요. 화면이 없으면 "준비 중" 이에요. */
function Extra({ label, icon, target, route }: ExtraProps): ReactElement
{
	const svg = (
		<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
			{icon}
		</svg>
	);
	if (!target)
	{
		return <span className="step-menu__item step-menu__item--off">{svg}{label}<Later /></span>;
	}
	const on = route === target;
	return (
		<a
			href={`#/${target}`}
			className={`step-menu__item${on ? ' step-menu__item--on' : ''}`}
			aria-current={on ? 'page' : undefined}
		>
			{svg}{label}
		</a>
	);
}

/** 파이프라인 10단계 메뉴예요. 화면이 있는 단계만 눌러져요. */
export function StepMenu({ route }: { route: Route }): ReactElement
{
	return (
		<nav className="step-menu" aria-label={t('파이프라인 단계', 'Pipeline steps')}>
			<p className="step-menu__label">{t('파이프라인 10단계', '10-step pipeline')}</p>
			<ol className="step-menu__list">
				{STEPS.map((step) => (
					<li key={step.number}>
						{step.route
							? (
								<a
									href={`#/${step.route}`}
									className={`step-menu__item${route === step.route ? ' step-menu__item--on' : ''}`}
									aria-current={route === step.route ? 'page' : undefined}
								>
									<span className="step-menu__number">{step.number}</span>{step.label}
								</a>
							)
							: (
								<span className="step-menu__item step-menu__item--off">
									<span className="step-menu__number">{step.number}</span>{step.label}<Later />
								</span>
							)}
					</li>
				))}
			</ol>
			<ul className="step-menu__list step-menu__extras">
				{EXTRAS.map(([label, icon, target]) => (
					<li key={label}>
						<Extra label={label} icon={icon} target={target} route={route} />
					</li>
				))}
			</ul>
		</nav>
	);
}
