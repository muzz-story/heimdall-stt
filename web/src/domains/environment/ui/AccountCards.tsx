import { type FormEvent, type ReactElement, useState } from 'react';

import { errorText } from '@/shared/api/http';
import { t } from '@/shared/i18n';
import { Alert, Badge, Button, Card, Field } from '@/shared/ui';

import { changePassword } from '../api/authApi';
import { confirmHint, passwordHint, validPassword } from '../model/auth';
import type { AuthUser } from '../model/types';
import { SetupForm } from './LoginPage';

/** 역할 이름이에요. */
export const ROLE_LABELS = { admin: t('관리자', 'Admin'), member: t('사용자', 'User') } as const;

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
			<Field label={t('지금 비밀번호', 'Current password')}>
				<input
					type="password"
					autoComplete="current-password"
					value={current}
					onChange={(event) => setCurrent(event.target.value)}
				/>
			</Field>
			<Field label={t('새 비밀번호', 'New password')} hint={passwordHint(next)}>
				<input
					type="password"
					autoComplete="new-password"
					value={next}
					onChange={(event) => setNext(event.target.value)}
				/>
			</Field>
			<Field label={t('새 비밀번호 확인', 'Confirm new password')} hint={confirmHint(next, again)}>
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
				{t('바꾸기', 'Change')}
			</Button>
			{done && (
				<Alert tone="info">
					{t('바꿨어요. 내 다른 기기는 모두 로그아웃됐어요.', 'Changed. Your other devices are all signed out.')}
				</Alert>
			)}
			{error && <Alert>{error}</Alert>}
		</form>
	);
}

/** 내 계정: 아이디 · 역할과 비밀번호 바꾸기예요. */
export function MyAccountCard({ user }: { user: AuthUser }): ReactElement
{
	return (
		<Card title={t('내 계정', 'My account')} aside={<Badge tone="success">{ROLE_LABELS[user.role]}</Badge>}>
			<div className="settings-page__enable">
				<dl className="settings-page__compare">
					<div>
						<dt>{t('로그인한 아이디', 'Signed in as')}</dt>
						<dd><b className="mono">{user.name}</b> · {ROLE_LABELS[user.role]}</dd>
					</div>
					<div>
						<dt>{t('비밀번호를 바꾸면', 'When you change the password')}</dt>
						<dd>
							{t(
								'지금 이 기기는 그대로 두고, 내 다른 기기는 모두 로그아웃돼요.',
								'This device stays signed in; your other devices are signed out.',
							)}
						</dd>
					</div>
					<div>
						<dt>{t('비밀번호를 잊으면', 'If you forget it')}</dt>
						<dd>{t('관리자가 "사용자" 에서 새 비밀번호를 정해 줘요.', 'An admin sets a new one under "Users".')}</dd>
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
		<Card
			title={t('로그인 켜기', 'Turn on sign-in')}
			aside={<Badge tone="warning">{t('지금은 로그인 꺼짐', 'Sign-in is off')}</Badge>}
		>
			<div className="settings-page__enable">
				<dl className="settings-page__compare">
					<div>
						<dt>{t('지금 (계정 없음)', 'Now (no accounts)')}</dt>
						<dd>
							{t(
								'스튜디오가 도는 이 PC 에서는 로그인 없이 모든 화면이 열려요. 다른 PC · 휴대폰에서 열면 막혀요.',
								'Every screen opens without sign-in on this PC, where the studio runs. Other PCs and phones are blocked.',
							)}
						</dd>
					</div>
					<div>
						<dt>{t('첫 관리자를 만들면', 'After the first admin')}</dt>
						<dd>
							{t(
								'이 PC 를 포함한 모든 기기에서 아이디 · 비밀번호로 로그인해야 열려요. 다른 사람 계정은 관리자가 이 화면에서 만들고, 누가 작업을 시작했는지 남아요.',
								'Every device, this PC included, needs a name and password. Admins create other accounts here, and who started each job is recorded.',
							)}
						</dd>
					</div>
				</dl>
				<SetupForm />
			</div>
		</Card>
	);
}
