import { useEffect, useState } from 'react';

import { ApiError } from '@/shared/api/http';

import { fetchEnv } from '../api/envApi';
import type { Env } from '../model/types';

/** 앱을 열 때 환경을 한 번 읽어요. 401 이면 locked 로 알려서 앱이 로그인 화면을 보여줘요. */
export function useEnv(): { env: Env | null; locked: boolean }
{
	const [env, setEnv] = useState<Env | null>(null);
	const [locked, setLocked] = useState(false);
	useEffect(() =>
	{
		fetchEnv().then(setEnv).catch((error: unknown) =>
		{
			setLocked(error instanceof ApiError && error.status === 401);
		});
	}, []);
	return { env, locked };
}
