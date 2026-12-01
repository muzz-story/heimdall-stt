import { api } from '@/shared/api/http';

import type { AuthState, Role, UserRow } from '../model/types';

function post(path: string, body?: object): Promise<unknown>
{
	return api<unknown>(path, { method: 'POST', body: body && JSON.stringify(body) });
}

/** 계정이 있는지 · 로그인했는지 · 누구인지 읽어요. */
export function fetchAuth(): Promise<AuthState>
{
	return api<AuthState>('/auth');
}

/** 첫 관리자 계정을 만들고 로그인해요 (스튜디오가 도는 PC 에서만). */
export function setupAdmin(name: string, password: string): Promise<unknown>
{
	return post('/auth/setup', { name, password });
}

/** 이름 · 비밀번호로 로그인해요. 세션은 HttpOnly 쿠키로 받아서 화면 코드는 볼 수 없어요. */
export function login(name: string, password: string): Promise<unknown>
{
	return post('/auth/login', { name, password });
}

/** 이 브라우저의 로그인을 끝내요. */
export function logout(): Promise<unknown>
{
	return post('/auth/logout');
}

/** 내 비밀번호를 바꿔요. 내 다른 기기는 모두 로그아웃돼요. */
export function changePassword(current: string, password: string): Promise<unknown>
{
	return post('/auth/password', { current, password });
}

/** 계정 목록이에요 (관리자만). */
export function fetchUsers(): Promise<UserRow[]>
{
	return api<UserRow[]>('/auth/users');
}

/** 계정을 만들어요 (관리자만). */
export function addUser(name: string, password: string, role: Role): Promise<unknown>
{
	return post('/auth/users', { name, password, role });
}

/** 역할을 바꿔요 (관리자만). */
export function setRole(id: number, role: Role): Promise<unknown>
{
	return api<unknown>(`/auth/users/${String(id)}/role`, { method: 'PUT', body: JSON.stringify({ role }) });
}

/** 비밀번호를 다시 정해 줘요 (관리자만). 그 사람의 기기는 모두 로그아웃돼요. */
export function resetPassword(id: number, password: string): Promise<unknown>
{
	const body = JSON.stringify({ password });
	return api<unknown>(`/auth/users/${String(id)}/password`, { method: 'PUT', body });
}

/** 계정을 지워요 (관리자만). */
export function deleteUser(id: number): Promise<unknown>
{
	return api<unknown>(`/auth/users/${String(id)}`, { method: 'DELETE' });
}
