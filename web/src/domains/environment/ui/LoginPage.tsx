import './LoginPage.css';

import { type FormEvent, type ReactElement, useState } from 'react';

import { errorText } from '@/shared/api/http';
import { t } from '@/shared/i18n';
import { Alert, Button, Card, CodeBlock, Field } from '@/shared/ui';

import { login, setupAdmin } from '../api/authApi';
import { confirmHint, nameHint, passwordHint, validName, validPassword } from '../model/auth';
import type { AuthState } from '../model/types';

interface Sender
{
	busy: boolean;
	error: string;
	send: (event: FormEvent) => void;
}

/** 비밀번호를 보내고, 되면 새로 고쳐 앱을 열어요 (세션은 HttpOnly 쿠키로 와요). */
function useSender(action: () => Promise<unknown>): Sender
{
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState('');
	const send = (event: FormEvent): void =>
	{
		event.preventDefault();
		setBusy(true);
		setError('');
		action()
			.then(() => window.location.reload())
			.catch((reason: unknown) =>
			{
				setError(errorText(reason));
				setBusy(false);
			});
	};
	return { busy, error, send };
}

/** 아이디 칸이에요 (로그인 · 첫 관리자 공통). */
interface NameProps
{
	value: string;
	onChange: (next: string) => void;
	/** 새 계정을 만들 때 아이디 규칙을 보여줘요. */
	rule?: boolean;
}

function NameField({ value, onChange, rule = false }: NameProps): ReactElement
{
	return (
		<Field label={t('아이디', 'User name')} hint={rule ? nameHint(value) : undefined}>
			<input
				autoComplete="username"
				autoCapitalize="none"
				spellCheck={false}
				value={value}
				onChange={(event) => onChange(event.target.value.trim().toLowerCase())}
			/>
		</Field>
	);
}

function LoginForm(): ReactElement
{
	const [name, setName] = useState('');
	const [password, setPassword] = useState('');
	const { busy, error, send } = useSender(() => login(name, password));
	return (
		<form className="login-page__form" onSubmit={send}>
			<NameField value={name} onChange={setName} />
			<Field label={t('비밀번호', 'Password')}>
				<input
					type="password"
					autoComplete="current-password"
					value={password}
					onChange={(event) => setPassword(event.target.value)}
				/>
			</Field>
			<Button variant="primary" type="submit" disabled={busy || !name || !password}>{t('로그인', 'Sign in')}</Button>
			{error && <Alert>{error}</Alert>}
		</form>
	);
}

/** 첫 관리자 계정 만들기 (비밀번호는 두 번). 로그인 화면과 설정 카드가 같이 써요. */
export function SetupForm(): ReactElement
{
	const [name, setName] = useState('');
	const [password, setPassword] = useState('');
	const [again, setAgain] = useState('');
	const { busy, error, send } = useSender(() => setupAdmin(name, password));
	const ready = validName(name) && validPassword(password) && again === password;
	return (
		<form className="login-page__form" onSubmit={send}>
			<NameField value={name} onChange={setName} rule />
			<Field label={t('비밀번호', 'Password')} hint={passwordHint(password)}>
				<input
					type="password"
					autoComplete="new-password"
					value={password}
					onChange={(event) => setPassword(event.target.value)}
				/>
			</Field>
			<Field label={t('비밀번호 확인', 'Confirm password')} hint={confirmHint(password, again)}>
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
				disabled={busy || !ready}
			>
				{t('관리자 계정 만들기', 'Create admin account')}
			</Button>
			{error && <Alert>{error}</Alert>}
		</form>
	);
}

type Mode = 'login' | 'setup' | 'elsewhere';

const TITLES: Record<Mode, string> = {
	login: t('로그인', 'Sign in'),
	setup: t('첫 관리자 계정 만들기', 'Create the first admin'),
	elsewhere: t('아직 계정이 없어요', 'No accounts yet'),
};

/** 비밀번호를 정했으면 로그인, 아니면 이 PC 에서만 처음 정하기, 다른 PC 면 안내예요. */
function modeOf(auth: AuthState | null): Mode
{
	if (!auth || auth.has_users)
	{
		return 'login';
	}
	return auth.local ? 'setup' : 'elsewhere';
}

const BODIES: Record<Mode, ReactElement> = {
	login: <LoginForm />,
	setup: (
		<>
			<p className="muted">
				{t(
					'만들면 이 PC 를 포함한 모든 기기에서 로그인해야 써요. 다른 사람 계정은 로그인한 뒤 설정에서 만들어요.',
					'After this, every device including this PC needs to sign in. Create other accounts in Settings after signing in.',
				)}
			</p>
			<SetupForm />
		</>
	),
	elsewhere: (
		<>
			<p className="muted">
				{t(
					'다른 PC 에서 쓰려면, 스튜디오가 도는 PC 에서 먼저 화면을 열어 관리자 계정을 만들거나 아래 명령을 실행해요.',
					'To use it from another PC, first open the studio on the PC it runs on and create an admin account, or run this command.',
				)}
			</p>
			<CodeBlock>{t('heimdall-studio user add <아이디> --role admin', 'heimdall-studio user add <name> --role admin')}</CodeBlock>
		</>
	),
};

/** 앱 대신 보이는 로그인 화면이에요. 계정이 아직 없으면 이 PC 에서만 첫 관리자를 만들어요. */
export function LoginPage({ auth }: { auth: AuthState | null }): ReactElement
{
	const mode = modeOf(auth);
	return (
		<main className="login-page">
			<div className="login-page__box">
				<p className="login-page__brand">STT Studio · Heimdall</p>
				<Card title={TITLES[mode]}>{BODIES[mode]}</Card>
			</div>
		</main>
	);
}
