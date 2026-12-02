import { lazy, type ReactElement, Suspense, useState } from 'react';

import { AssistantPanel } from '@/domains/assistant';

import { EvalsetPage, ImportPage, PreprocessPage } from '@/domains/data';
import {
	AuditPage,
	type Env,
	EnvPage,
	LoginPage,
	logout,
	needsLogin,
	SettingsPage,
	useAuth,
	useEnv,
} from '@/domains/environment';
import { DeployPage, EvaluatePage, ExperimentsPage, ModelSelectPage } from '@/domains/evaluation';
import { TestPage } from '@/domains/serving';
import { t } from '@/shared/i18n';
import { ReviewPage } from '@/domains/transcription';

import { manualFor } from './help/manual';
import { AppLayout } from './layout/AppLayout';
import { HelpPanel } from './layout/HelpPanel';
import { type Route, useRoute } from './routes';

// 학습 화면은 차트 라이브러리(amCharts)가 커서 그 화면을 열 때 불러와요
const TrainPage = lazy(() => import('@/domains/training').then((module) => ({ default: module.TrainPage })));
const NewExperimentPage = lazy(() =>
	import('@/domains/training').then((module) => ({ default: module.NewExperimentPage })));
const CloudPage = lazy(() => import('@/domains/training').then((module) => ({ default: module.CloudPage })));

/**
 * 7단계 화면이에요. #/train/new/<부모 실험 id 또는 베이스 모델> 은 새 실험,
 * #/train/cloud/<실험 id> 는 클라우드 학습 패키지예요.
 */
function trainPage(
	arg: string | undefined,
	extra: string,
	id: number | null,
	env: Env | null,
): ReactElement
{
	if (arg === 'new')
	{
		return <NewExperimentPage from={extra} />;
	}
	return arg === 'cloud' ? <CloudPage experimentId={Number(extra) || null} /> : <TrainPage jobId={id} env={env} />;
}

/**
 * 오른쪽 패널(도우미 · 사용 설명)을 열지예요. 이 브라우저에 기억해요.
 * @param key localStorage 이름.
 * @param first 처음 열었을 때 열어 둘지.
 */
function usePanelOpen(key: string, first: boolean): [boolean, () => void]
{
	const [open, setOpen] = useState(() =>
	{
		const saved = window.localStorage.getItem(key);
		return saved === null ? first : saved === 'open';
	});
	const toggle = (): void =>
	{
		window.localStorage.setItem(key, open ? 'closed' : 'open');
		setOpen(!open);
	};
	return [open, toggle];
}

interface SidePanels
{
	assistant: ReactElement | null;
	toggleAssistant: () => void;
	help: ReactElement | null;
	toggleHelp: () => void;
}

/** 오른쪽 패널 둘(도우미 · 지금 화면의 사용 설명)이에요. 닫혀 있으면 null 이에요. */
function useSidePanels(route: Route, arg: string | undefined): SidePanels
{
	const [assistant, toggleAssistant] = usePanelOpen('heimdall.assistant', true);
	const [help, toggleHelp] = usePanelOpen('heimdall.help', false);
	return {
		assistant: assistant ? <AssistantPanel screen={[route, arg].filter(Boolean).join('/')} /> : null,
		toggleAssistant,
		help: help ? <HelpPanel manual={manualFor(route, arg)} onClose={toggleHelp} /> : null,
		toggleHelp,
	};
}

/** 앱 틀에 주소(#/<단계>)에 맞는 도메인 화면을 놓아요. */
export function App(): ReactElement
{
	const { route, arg, extra } = useRoute();
	const { env, locked } = useEnv();
	const auth = useAuth();
	const id = Number(arg) || null;
	const panels = useSidePanels(route, arg);
	const pages: Record<Route, ReactElement> = {
		env: <EnvPage env={env} />,
		import: <ImportPage />,
		preprocess: <PreprocessPage />,
		evalset: <EvalsetPage />,
		review: <ReviewPage />,
		models: <ModelSelectPage />,
		train: trainPage(arg, extra, id, env),
		evaluate: <EvaluatePage experimentId={id} />,
		deploy: <DeployPage modelId={id} />,
		test: <TestPage />,
		experiments: <ExperimentsPage />,
		settings: <SettingsPage />,
		logs: <AuditPage />,
	};
	if (needsLogin(auth, locked))
	{
		return <LoginPage auth={auth} />;
	}
	const signOut = (): void =>
	{
		void logout().finally(() => window.location.reload());
	};
	return (
		<AppLayout
			env={env}
			route={route}
			assistant={panels.assistant}
			onToggleAssistant={panels.toggleAssistant}
			help={panels.help}
			onToggleHelp={panels.toggleHelp}
			user={auth?.user?.name ?? null}
			onLogout={auth?.signed_in ? signOut : null}
			loginOff={auth !== null && !auth.has_users}
		>
			<Suspense fallback={<p className="muted">{t('화면을 불러오는 중…', 'Loading…')}</p>}>
				{pages[route]}
			</Suspense>
		</AppLayout>
	);
}
