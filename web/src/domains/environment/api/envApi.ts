import { api } from '@/shared/api/http';

import type { Env } from '../model/types';

/** 이 PC 의 GPU · 저장 공간을 읽어요. */
export function fetchEnv(): Promise<Env>
{
	return api<Env>('/env');
}
