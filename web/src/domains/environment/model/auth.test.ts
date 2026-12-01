import { describe, expect, it } from 'vitest';

import {
	canAdmin,
	confirmHint,
	nameHint,
	needsLogin,
	passwordHint,
	validName,
	validPassword,
} from './auth';
import type { AuthState } from './types';

const OPEN: AuthState = { has_users: false, signed_in: false, user: null, local: true };
const MEMBER = { id: 2, name: 'kim', role: 'member' } as const;

describe('login gate', () =>
{
	it('asks to sign in once accounts exist, and blocks other PCs until one does', () =>
	{
		expect(needsLogin(OPEN, false)).toBe(false);
		expect(needsLogin({ ...OPEN, local: false }, false)).toBe(true);
		expect(needsLogin({ ...OPEN, has_users: true }, false)).toBe(true);
		const member = { ...OPEN, has_users: true, signed_in: true, user: MEMBER };
		expect(needsLogin(member, false)).toBe(false);
		expect(needsLogin(null, true)).toBe(true);
		expect(needsLogin(null, false)).toBe(false);
	});

	it('lets admins, or anyone before accounts exist, change shared settings', () =>
	{
		const signed = { ...OPEN, has_users: true, signed_in: true };
		expect(canAdmin(OPEN)).toBe(true);
		expect(canAdmin({ ...signed, user: MEMBER })).toBe(false);
		expect(canAdmin({ ...signed, user: { ...MEMBER, role: 'admin' } })).toBe(true);
		expect(canAdmin(null)).toBe(false);
	});

	it('checks user names the same way the API does', () =>
	{
		expect(['minsu', 'kim.lee', 'a1', 'x_2-y'].every(validName)).toBe(true);
		expect(['홍길동', 'Kim', 'a', '-kim', 'kim lee', 'a'.repeat(33)].some(validName)).toBe(false);
		expect(nameHint('')).toContain('2~32자');
		expect(nameHint('홍길동')).toMatch(/^아이디 모양이 맞지 않아요/);
	});

	it('tells the password length rule and when the two entries differ', () =>
	{
		expect(validPassword('a'.repeat(10))).toBe(true);
		expect(validPassword('short') || validPassword('a'.repeat(201))).toBe(false);
		expect(passwordHint('')).toContain('10~200자');
		expect(passwordHint('short')).toContain('지금 5자');
		expect(confirmHint('same pass!', 'other')).toBe('위 비밀번호와 달라요');
		expect(confirmHint('same pass!', 'same pass!')).not.toContain('달라요');
	});
});
