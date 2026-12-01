import { type FormEvent, type ReactElement, useCallback, useEffect, useState } from 'react';

import { errorText } from '@/shared/api/http';
import { Alert, Button, Card, DataTable, Field } from '@/shared/ui';

import { addUser, deleteUser, fetchUsers, resetPassword, setRole } from '../api/authApi';
import { nameHint, passwordHint, validName, validPassword } from '../model/auth';
import type { Role, UserRow } from '../model/types';
import { ROLE_LABELS } from './AccountCards';

function when(at: string | null): string
{
	return at ? new Date(at).toLocaleString('ko-KR', { dateStyle: 'short', timeStyle: 'short' }) : '-';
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
			<td className="mono">{row.name}{me && <span className="muted"> (나)</span>}</td>
			<td>
				<select
					aria-label={`${row.name} 역할`}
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
					? <Button size="sm" onClick={() => setPassword('')}>새 비밀번호</Button>
					: (
						<>
							<input
								type="password"
								aria-label={`${row.name} 새 비밀번호`}
								placeholder="새 비밀번호 (10~200자)"
								autoComplete="new-password"
								value={password}
								onChange={(event) => setPassword(event.target.value)}
							/>
							<Button size="sm" variant="primary" disabled={!validPassword(password)} onClick={reset}>
								저장
							</Button>
						</>
					)}
				{!me && (
					<Button size="sm" variant="danger" onClick={() => (sure ? run(deleteUser(row.id)) : setSure(true))}>
						{sure ? '정말 지워요' : '지우기'}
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
					<dd>모든 단계에 더해 계정 · 외부 서비스 키 · 도우미 설정 · 서버 폴더 가져오기까지 해요.</dd>
				</div>
				<div>
					<dt>{ROLE_LABELS.member}</dt>
					<dd>데이터 · 전사 · 학습 · 평가 · 서빙 단계를 해요. 가져오기는 올린 파일만 써요.</dd>
				</div>
				<div>
					<dt>처음 비밀번호</dt>
					<dd>만든 사람이 직접 전하고, 받은 사람이 "내 계정" 에서 바꿔요.</dd>
				</div>
			</dl>
			<form className="login-page__form" onSubmit={submit}>
				<Field label="아이디" hint={nameHint(name)}>
					<input
						autoComplete="off"
						spellCheck={false}
						value={name}
						onChange={(event) => setName(event.target.value.trim().toLowerCase())}
					/>
				</Field>
				<Field label="처음 비밀번호" hint={passwordHint(password)}>
					<input
						type="password"
						autoComplete="new-password"
						value={password}
						onChange={(event) => setPassword(event.target.value)}
					/>
				</Field>
				<Field label="역할">
					<select
						value={role}
						onChange={(event) => setRoleValue(event.target.value as Role)}
					>
						<option value="member">{ROLE_LABELS.member}</option>
						<option value="admin">{ROLE_LABELS.admin}</option>
					</select>
				</Field>
				<Button variant="primary" type="submit" disabled={!ready}>
					계정 만들기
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
		<Card title="사용자" aside={<span className="muted">{rows.length}명</span>}>
			<DataTable label="사용자 목록">
				<thead>
					<tr>
						<th>아이디</th>
						<th>역할</th>
						<th className="data-table__num">마지막 로그인</th>
						<th>관리</th>
					</tr>
				</thead>
				<tbody>
					{rows.map((row) => (
						<UserLine key={row.id} row={row} me={row.id === myId} run={run} />
					))}
				</tbody>
			</DataTable>
			{error && <Alert>{error}</Alert>}
			<h3 className="settings-page__subhead">새 계정</h3>
			<AddUserForm run={run} />
		</Card>
	);
}
