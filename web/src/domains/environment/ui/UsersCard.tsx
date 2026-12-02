import { type FormEvent, type ReactElement, useCallback, useEffect, useState } from 'react';

import { errorText } from '@/shared/api/http';
import { locale, t } from '@/shared/i18n';
import { Alert, Button, Card, DataTable, Field } from '@/shared/ui';

import { addUser, deleteUser, fetchUsers, resetPassword, setRole } from '../api/authApi';
import { nameHint, passwordHint, validName, validPassword } from '../model/auth';
import type { Role, UserRow } from '../model/types';
import { ROLE_LABELS } from './AccountCards';

function when(at: string | null): string
{
	return at ? new Date(at).toLocaleString(locale, { dateStyle: 'short', timeStyle: 'short' }) : '-';
}

interface RowProps
{
	row: UserRow;
	me: boolean;
	run: (work: Promise<unknown>) => void;
}

/** 사용자 한 줄: 역할 바꾸기 · 비밀번호 다시 정하기 · 지우기 (지우기는 한 번 더 눌러요). */
function UserLine({ row, me, run }: RowProps): ReactElement
{
	const [password, setPassword] = useState<string | null>(null);
	const [sure, setSure] = useState(false);
	const reset = (): void =>
	{
		if (password !== null)
		{
			run(resetPassword(row.id, password));
		}
		setPassword(null);
	};
	return (
		<tr>
			<td className="mono">{row.name}{me && <span className="muted"> {t('(나)', '(me)')}</span>}</td>
			<td>
				<select
					aria-label={t(`${row.name} 역할`, `${row.name} role`)}
					value={row.role}
					onChange={(event) => run(setRole(row.id, event.target.value as Role))}
				>
					<option value="member">{ROLE_LABELS.member}</option>
					<option value="admin">{ROLE_LABELS.admin}</option>
				</select>
			</td>
			<td className="data-table__num">{when(row.last_login)}</td>
			<td className="users-card__actions">
				{password === null
					? <Button size="sm" onClick={() => setPassword('')}>{t('새 비밀번호', 'New password')}</Button>
					: (
						<>
							<input
								type="password"
								aria-label={t(`${row.name} 새 비밀번호`, `${row.name} new password`)}
								placeholder={t('새 비밀번호 (10~200자)', 'New password (10–200 characters)')}
								autoComplete="new-password"
								value={password}
								onChange={(event) => setPassword(event.target.value)}
							/>
							<Button size="sm" variant="primary" disabled={!validPassword(password)} onClick={reset}>
								{t('저장', 'Save')}
							</Button>
						</>
					)}
				{!me && (
					<Button size="sm" variant="danger" onClick={() => (sure ? run(deleteUser(row.id)) : setSure(true))}>
						{sure ? t('정말 지워요', 'Really delete') : t('지우기', 'Delete')}
					</Button>
				)}
			</td>
		</tr>
	);
}

/** 새 계정 만들기: 아이디 · 처음 비밀번호 · 역할. 처음 비밀번호는 만든 사람이 전하고, 받은 사람이 바꿔요. */
function AddUserForm({ run }: { run: (work: Promise<unknown>) => void }): ReactElement
{
	const [name, setName] = useState('');
	const [password, setPassword] = useState('');
	const [role, setRoleValue] = useState<Role>('member');
	const ready = validName(name) && validPassword(password);
	const submit = (event: FormEvent): void =>
	{
		event.preventDefault();
		run(addUser(name, password, role).then(() =>
		{
			setName('');
			setPassword('');
		}));
	};
	return (
		<div className="settings-page__enable">
			<dl className="settings-page__compare">
				<div>
					<dt>{ROLE_LABELS.admin}</dt>
					<dd>
						{t(
							'모든 단계에 더해 계정 · 외부 서비스 키 · 도우미 설정 · 서버 폴더 가져오기까지 해요.',
							'Every step, plus accounts, service keys, assistant settings and server folder import.',
						)}
					</dd>
				</div>
				<div>
					<dt>{ROLE_LABELS.member}</dt>
					<dd>
						{t(
							'데이터 · 전사 · 학습 · 평가 · 서빙 단계를 해요. 가져오기는 올린 파일만 써요.',
							'The data, transcription, training, evaluation and serving steps. Imports use uploaded files only.',
						)}
					</dd>
				</div>
				<div>
					<dt>{t('처음 비밀번호', 'First password')}</dt>
					<dd>
						{t(
							'만든 사람이 직접 전하고, 받은 사람이 "내 계정" 에서 바꿔요.',
							'The creator hands it over, and the new user changes it under "My account".',
						)}
					</dd>
				</div>
			</dl>
			<form className="login-page__form" onSubmit={submit}>
				<Field label={t('아이디', 'User name')} hint={nameHint(name)}>
					<input
						autoComplete="off"
						spellCheck={false}
						value={name}
						onChange={(event) => setName(event.target.value.trim().toLowerCase())}
					/>
				</Field>
				<Field label={t('처음 비밀번호', 'First password')} hint={passwordHint(password)}>
					<input
						type="password"
						autoComplete="new-password"
						value={password}
						onChange={(event) => setPassword(event.target.value)}
					/>
				</Field>
				<Field label={t('역할', 'Role')}>
					<select
						value={role}
						onChange={(event) => setRoleValue(event.target.value as Role)}
					>
						<option value="member">{ROLE_LABELS.member}</option>
						<option value="admin">{ROLE_LABELS.admin}</option>
					</select>
				</Field>
				<Button variant="primary" type="submit" disabled={!ready}>
					{t('계정 만들기', 'Create account')}
				</Button>
			</form>
		</div>
	);
}

/** 사용자 관리 (관리자만): 목록 · 역할 · 비밀번호 다시 정하기 · 지우기 · 새 계정. */
export function UsersCard({ myId }: { myId: number | null }): ReactElement
{
	const [rows, setRows] = useState<UserRow[]>([]);
	const [error, setError] = useState('');
	const reload = useCallback((): void =>
	{
		fetchUsers().then(setRows).catch((reason: unknown) => setError(errorText(reason)));
	}, []);
	useEffect(reload, [reload]);
	const run = (work: Promise<unknown>): void =>
	{
		setError('');
		work.then(reload).catch((reason: unknown) => setError(errorText(reason)));
	};
	return (
		<Card
			title={t('사용자', 'Users')}
			aside={<span className="muted">{t(`${rows.length}명`, `${rows.length} people`)}</span>}
		>
			<DataTable label={t('사용자 목록', 'User list')}>
				<thead>
					<tr>
						<th>{t('아이디', 'Name')}</th>
						<th>{t('역할', 'Role')}</th>
						<th className="data-table__num">{t('마지막 로그인', 'Last sign-in')}</th>
						<th>{t('관리', 'Manage')}</th>
					</tr>
				</thead>
				<tbody>
					{rows.map((row) => (
						<UserLine key={row.id} row={row} me={row.id === myId} run={run} />
					))}
				</tbody>
			</DataTable>
			{error && <Alert>{error}</Alert>}
			<h3 className="settings-page__subhead">{t('새 계정', 'New account')}</h3>
			<AddUserForm run={run} />
		</Card>
	);
}
