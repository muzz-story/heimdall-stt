import { useEffect, useState } from 'react';

import { t } from '@/shared/i18n';

/**
 * 화면이 있는 주소 이름이에요.
 * #/env, #/import, #/preprocess, #/review, #/evalset, #/models,
 * #/train/<작업> (· new · cloud/<실험>), #/evaluate/<실험>, #/deploy/<모델>, #/test,
 * #/experiments, #/settings, #/logs
 */
export type Route =
	| 'env' | 'import' | 'preprocess' | 'review' | 'evalset' | 'models' | 'train' | 'evaluate' | 'deploy' | 'test'
	| 'experiments' | 'settings' | 'logs';

const ROUTES: readonly Route[] = [
	'env', 'import', 'preprocess', 'review', 'evalset', 'models', 'train', 'evaluate', 'deploy', 'test', 'experiments',
	'settings', 'logs',
];

export interface Step
{
	number: number;
	label: string;
	/** 화면이 아직 없으면 비워 둬요. */
	route?: Route;
}

/** 파이프라인 10단계예요. 단계 메뉴에 이 순서로 보여요. */
export const STEPS: readonly Step[] = [
	{ number: 1, label: t('환경 점검', 'Environment'), route: 'env' },
	{ number: 2, label: t('데이터 가져오기', 'Import data'), route: 'import' },
	{ number: 3, label: t('전처리', 'Preprocess'), route: 'preprocess' },
	{ number: 4, label: t('전사 · 검수', 'Transcribe · review'), route: 'review' },
	{ number: 5, label: t('평가셋 만들기', 'Eval set'), route: 'evalset' },
	{ number: 6, label: t('모델 선택', 'Choose a model'), route: 'models' },
	{ number: 7, label: t('학습', 'Train'), route: 'train' },
	{ number: 8, label: t('평가', 'Evaluate'), route: 'evaluate' },
	{ number: 9, label: t('변환 · 배포', 'Convert · deploy'), route: 'deploy' },
	{ number: 10, label: t('테스트', 'Test'), route: 'test' },
];

/** 주소의 #/<단계>/<값> 을 읽어요. 모르는 주소는 검수 화면으로 보내요. */
export function useRoute(): { route: Route; arg: string | undefined; extra: string }
{
	const [hash, setHash] = useState(window.location.hash);
	useEffect(() =>
	{
		const update = (): void => setHash(window.location.hash);
		window.addEventListener('hashchange', update);
		return () => window.removeEventListener('hashchange', update);
	}, []);
	const [, name, arg, extra = ''] = hash.split('/');
	const route = ROUTES.find((known) => known === name) ?? 'review';
	return { route, arg, extra: decodeURIComponent(extra) };
}
