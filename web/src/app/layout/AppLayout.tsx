import './AppLayout.css';

import type { CSSProperties, ReactElement, ReactNode } from 'react';

import { type Env, GpuChip } from '@/domains/environment';
import { type Lang, lang, setLang, t } from '@/shared/i18n';

import type { Route } from '../routes';
import { AppFooter } from './AppFooter';
import { StepMenu } from './StepMenu';
import { MAX_WIDTH, MIN_WIDTH, usePanelWidth } from './usePanelWidth';

/** 화면 언어 토글의 칸이에요 (코드 · 보이는 글자 · 풀어 쓴 이름). */
const LANGS: [Lang, string, string][] = [['ko', 'KO', '한국어'], ['en', 'EN', 'English']];

/** 상단바의 화면 언어 토글이에요. 지금 언어 칸이 눌린 모양이고, 다른 칸을 누르면 바뀌어요. */
function LangToggle(): ReactElement
{
	return (
		<div className="top-bar__lang" role="group" aria-label={t('화면 언어', 'Display language')}>
			{LANGS.map(([code, short, name]) => (
				<button
					key={code}
					type="button"
					className="top-bar__toggle"
					lang={code}
					title={name}
					aria-label={name}
					aria-pressed={lang === code}
					onClick={() => lang !== code && setLang(code)}
				>
					{short}
				</button>
			))}
		</div>
	);
}

interface AppLayoutProps
{
	env: Env | null;
	route: Route;
	/** 오른쪽 도우미 패널. null 이면 접어요. */
	assistant: ReactNode | null;
	onToggleAssistant: () => void;
	/** 지금 화면의 사용 설명 패널. null 이면 접어요. */
	help: ReactNode | null;
	onToggleHelp: () => void;
	/** 로그인한 사용자 이름. 계정이 없는 모드면 null. */
	user: string | null;
	/** 로그인했으면 로그아웃, 아니면 null. */
	onLogout: (() => void) | null;
	/** 계정이 아직 없어 이 PC 에서만 열리는 모드예요. 설정으로 가는 표시를 둬요. */
	loginOff: boolean;
	children: ReactNode;
}

/** 상단바 · 단계 메뉴 · 작업 영역(맨 아래 출처 줄) · 도우미 패널 틀이에요 (디자인 가이드 4장). */
export function AppLayout(props: AppLayoutProps): ReactElement
{
	const { env, route, assistant, onToggleAssistant, help, onToggleHelp } = props;
	const { user, onLogout, loginOff, children } = props;
	const panel = usePanelWidth();
	const panelStyle = { '--assistant-width': `${String(panel.width)}px` } as CSSProperties;
	return (
		<>
			<header className="top-bar">
				<span className="top-bar__brand">STT Studio</span>
				<span className="top-bar__project">{t('Heimdall · 한국어 STT', 'Heimdall · Speech to text')}</span>
				<span className="top-bar__space" />
				<GpuChip env={env} />
				<button
					type="button"
					className="top-bar__toggle"
					aria-pressed={help !== null}
					onClick={onToggleHelp}
				>
					{t('사용 설명', 'Help')}
				</button>
				<button
					type="button"
					className="top-bar__toggle"
					aria-pressed={assistant !== null}
					onClick={onToggleAssistant}
				>
					{t('도우미', 'Assistant')}
				</button>
				<LangToggle />
				{loginOff && (
					<a
						className="top-bar__off"
						href="#/settings"
						title={t('설정에서 첫 관리자를 만들면 로그인이 켜져요', 'Create the first admin in Settings to turn on sign-in')}
					>
						{t('로그인 꺼짐 · 이 PC 에서만', 'Sign-in off · this PC only')}
					</a>
				)}
				{user && <span className="top-bar__user mono">{user}</span>}
				{onLogout && (
					<button type="button" className="top-bar__toggle" onClick={onLogout}>{t('로그아웃', 'Sign out')}</button>
				)}
			</header>
			<div className="app-layout">
				<StepMenu route={route} />
				<main className="app-layout__work">
					{children}
					<AppFooter env={env} />
				</main>
				{help}
				{assistant !== null && (
					<aside className="app-layout__assistant" style={panelStyle}>
						<div
							className="app-layout__resize"
							role="separator"
							aria-orientation="vertical"
							aria-label={t(
								'도우미 너비 (끌거나 ← → 키, 두 번 누르면 처음 너비)',
								'Assistant width (drag or ← → keys, double-click to reset)',
							)}
							aria-valuemin={MIN_WIDTH}
							aria-valuemax={MAX_WIDTH}
							aria-valuenow={panel.width}
							tabIndex={0}
							title={t('끌어서 너비 바꾸기 · 두 번 누르면 처음 너비', 'Drag to resize · double-click to reset')}
							{...panel.handle}
						/>
						{assistant}
					</aside>
				)}
			</div>
		</>
	);
}
