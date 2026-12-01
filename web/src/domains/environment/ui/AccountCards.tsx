import { type FormEvent, type ReactElement, useState } from 'react';

import { errorText } from '@/shared/api/http';
import { Alert, Badge, Button, Card, Field } from '@/shared/ui';

import { changePassword } from '../api/authApi';
import { confirmHint, passwordHint, validPassword } from '../model/auth';
import type { AuthUser } from '../model/types';
import { SetupForm } from './LoginPage';

/** 역할 이름이에요. */
export const ROLE_LABELS = { admin: '관리자', member: '사용자' } as const;

/** 지금 비밀번호와 새 비밀번호로 바꿔요. 내 다른 기기는 모두 로그아웃돼요. */
function ChangeForm(): ReactElement
{
	const [current, setCurrent] = useState('');
	const [next, setNext] = useState('');
	const [again, setAgain] = useState('');
	const [done, setDone] = useState(false);
	const [error, setError] = useState('');
	const submit = (event: FormEvent): void =>
	{
		event.preventDefault();
		setError('');
		setDone(false);
		changePassword(current, next)
			.then(() =>
			{
				setDone(true);
				setCurrent('');
				setNext('');
				setAgain('');
			})
			.catch((reason: unknown) => setError(errorText(reason)));
	};
	return (
		<form className="login-page__form" onSubmit={submit}>
			<Field label="지금 비밀번호">
				<input
					type="password"
					autoComplete="current-password"
					value={current}
					onChange={(event) => setCurrent(event.target.value)}
				/>
			</Field>
			<Field label="새 비밀번호" hint={passwordHint(next)}>
				<input
					type="password"
					autoComplete="new-password"
					value={next}
					onChange={(event) => setNext(event.target.value)}
				/>
			</Field>
			<Field label="새 비밀번호 확인" hint={confirmHint(next, again)}>
				<input
					type="password"
					autoComplete="new-password"
					value={again}
					onChange={(event) => setAgain(event.target.value)}
				/>
			</Field>
			<Button
				variant="primary"
				type="submit"
				disabled={!current || !validPassword(next) || again !== next}
			>
				바꾸기
			</Button>
			{done && <Alert tone="info">바꿨어요. 내 다른 기기는 모두 로그아웃됐어요.</Alert>}
			{error && <Alert>{error}</Alert>}
		</form>
	);
}

/** 내 계정: 아이디 · 역할과 비밀번호 바꾸기예요. */
export function MyAccountCard({ user }: { user: AuthUser }): ReactElement
{
	return (
		<Card title="내 계정" aside={<Badge tone="success">{ROLE_LABELS[user.role]}</Badge>}>
			<div className="settings-page__enable">
				<dl className="settings-page__compare">
					<div>
						<dt>로그인한 아이디</dt>
						<dd><b className="mono">{user.name}</b> · {ROLE_LABELS[user.role]}</dd>
					</div>
					<div>
						<dt>비밀번호를 바꾸면</dt>
						<dd>지금 이 기기는 그대로 두고, 내 다른 기기는 모두 로그아웃돼요.</dd>
					</div>
					<div>
						<dt>비밀번호를 잊으면</dt>
						<dd>관리자가 "사용자" 에서 새 비밀번호를 정해 줘요.</dd>
					</div>
				</dl>
				<ChangeForm />
			</div>
		</Card>
	);
}

/** 계정이 없을 때(이 PC 에서만 열림) 첫 관리자를 만들어 로그인을 켜요. */
export function EnableLoginCard(): ReactElement
{
	return (
		<Card title="로그인 켜기" aside={<Badge tone="warning">지금은 로그인 꺼짐</Badge>}>
			<div className="settings-page__enable">
				<dl className="settings-page__compare">
					<div>
						<dt>지금 (계정 없음)</dt>
						<dd>
							스튜디오가 도는 이 PC 에서는 로그인 없이 모든 화면이 열려요. 다른 PC · 휴대폰에서 열면
							막혀요.
						</dd>
					</div>
					<div>
						<dt>첫 관리자를 만들면</dt>
						<dd>
							이 PC 를 포함한 모든 기기에서 아이디 · 비밀번호로 로그인해야 열려요. 다른 사람 계정은
							관리자가 이 화면에서 만들고, 누가 작업을 시작했는지 남아요.
						</dd>
					</div>
				</dl>
				<SetupForm />
			</div>
		</Card>
	);
}
