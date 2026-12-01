import { useEffect, useState } from 'react';

import { fetchAuth } from '../api/authApi';
import type { AuthState } from '../model/types';

/** 앱을 열 때 로그인 상태를 한 번 읽어요. 읽지 못하면 null 이에요 (API 가 꺼져 있을 때). */
export function useAuth(): AuthState | null
{
	const [auth, setAuth] = useState<AuthState | null>(null);
	useEffect(() =>
	{
		fetchAuth().then(setAuth).catch(() => setAuth(null));
	}, []);
	return auth;
}
