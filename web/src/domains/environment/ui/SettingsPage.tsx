import './SettingsPage.css';

import { type ReactElement, type ReactNode, useEffect, useState } from 'react';

import { AssistantSettings } from '@/domains/assistant';
import { errorText } from '@/shared/api/http';
import { t } from '@/shared/i18n';
import { Alert, PageHeader, TechNote, TechNoteGrid } from '@/shared/ui';

import { fetchKeys } from '../api/settingsApi';
import { useAuth } from '../hooks/useAuth';
import { canAdmin } from '../model/auth';
import type { AuthState, Key } from '../model/types';
import { EnableLoginCard, MyAccountCard } from './AccountCards';
import { KeyCard } from './KeyCard';
import { LanguageCard } from './LanguageCard';
import { ResetCard } from './ResetCard';
import { UsersCard } from './UsersCard';

interface SectionProps
{
	title: string;
	note: string;
	children: ReactNode;
}

/** 설정의 한 묶음 (제목 · 한 줄 설명 · 카드들). */
function Section({ title, note, children }: SectionProps): ReactElement
{
	return (
		<section className="settings-page__section" aria-label={title}>
			<header>
				<h2>{title}</h2>
				<p className="muted">{note}</p>
			</header>
			{children}
		</section>
	);
}

/** 외부 서비스 키 카드들이에요 (관리자만 읽어요). */
function KeysSection({ onChanged }: { onChanged: () => void }): ReactElement
{
	const [keys, setKeys] = useState<Key[] | null>(null);
	const [error, setError] = useState('');
	useEffect(() =>
	{
		fetchKeys().then(setKeys).catch((reason: unknown) => setError(errorText(reason)));
	}, []);
	const replace = (next: Key): void =>
	{
		setKeys((old) => old?.map((item) => (item.name === next.name ? next : item)) ?? null);
		onChanged();
	};
	return (
		<Section
			title={t('외부 서비스 키', 'Service keys')}
			note={t(
				'화자 분리 모델 · 도우미(LLM) 키예요. 넣은 값은 이 PC 에만 두고 다시 보여주지 않아요.',
				'Keys for the diarization model and the assistant (LLM). Values stay only on this PC and are never shown again.',
			)}
		>
			{error && <Alert>{error}</Alert>}
			<div className="settings-page__grid">
				{keys?.map((item) => <KeyCard key={item.name} item={item} onChange={replace} />)}
			</div>
		</Section>
	);
}

/** 내 계정이거나, 계정이 없으면 로그인 켜기예요. */
function AccountSection({ auth }: { auth: AuthState }): ReactElement
{
	return (
		<Section title={t('계정', 'Accounts')} note={t('스튜디오에 들어오는 사람과 역할이에요.', 'Who can enter the studio, and their roles.')}>
			{auth.user
				? <MyAccountCard user={auth.user} />
				: <EnableLoginCard />}
			{auth.has_users && auth.user?.role === 'admin' && <UsersCard myId={auth.user.id} />}
		</Section>
	);
}

/** 설정: 계정 · 사용자, 도우미, 외부 서비스 키. 도우미 · 키 · 사용자는 관리자만 바꿔요. */
export function SettingsPage(): ReactElement
{
	const auth = useAuth();
	const admin = canAdmin(auth);
	// 키를 넣으면 도우미 카드가 '쓸 수 있어요' 를 다시 읽게 해요
	const [keysChanged, setKeysChanged] = useState(0);
	return (
		<div className="settings-page">
			<PageHeader step={t('설정', 'Settings')} title={t('설정', 'Settings')}>
				{t('계정과 역할, 언어, 도우미, 외부 서비스 키를 정해요.', 'Accounts and roles, language, assistant and service keys.')}
			</PageHeader>
			{auth && <AccountSection auth={auth} />}
			{auth && !admin && (
				<Alert tone="info">
					{t('언어 · 도우미 · 외부 서비스 키 · 사용자는 관리자가 정해요.', 'Admins set the language, assistant, service keys and users.')}
				</Alert>
			)}
			{admin && (
				<Section
					title={t('언어', 'Language')}
					note={t(
						'학습 · 초안 · 채점 · 받아쓰기에 쓰는 언어예요. Whisper 가 아는 약 100개 언어에서 골라요.',
						'The language for training, drafts, scoring and transcription. Pick from the about 100 languages Whisper knows. The display language is the button at the top.',
					)}
				>
					<LanguageCard />
				</Section>
			)}
			{admin && (
				<Section
					title={t('도우미', 'Assistant')}
					note={t('오른쪽 도우미 패널이 쓸 공급자 · 모델 · 로그인 방법이에요.', 'Provider, model and sign-in method for the assistant panel on the right.')}
				>
					<AssistantSettings refresh={keysChanged} />
				</Section>
			)}
			{admin && <KeysSection onChanged={() => setKeysChanged((count) => count + 1)} />}
			{admin && (
				<Section
					title={t('초기화', 'Reset')}
					note={t(
						'데이터 · 기록 · 로그를 모두 지우고 처음부터 다시 시작해요. 설정은 남아요.',
						'Erase all data, records and logs and start over. Settings stay.',
					)}
				>
					<ResetCard />
				</Section>
			)}
			<TechNoteGrid>
				<TechNote title={t('계정은 어떻게 지켜?', 'How are accounts protected?')}>
					<p>
						{t(
							'비밀번호는 원문 없이 scrypt 해시로만 DB 에 두고, 로그인은 자바스크립트가 읽을 수 없는 쿠키(HttpOnly)로 유지해요. 한 주소에서 1분에 5번 틀리면 잠시 막아요.',
							'Passwords are stored only as scrypt hashes, and sessions live in cookies JavaScript can\'t read (HttpOnly). Five failures from one address within a minute block it for a while.',
						)}
					</p>
					{t(
						<p>
							관리자는 계정 · 외부 서비스 키 · 도우미 설정까지, 사용자는 나머지 모든 단계를 해요. 전사를 고치면 고친
							사람 이름이 이력에 남아요. 비밀번호를 모두 잊으면 스튜디오가 도는 PC 에서
							<span className="mono"> heimdall-studio user password &lt;아이디&gt;</span> 으로 다시 정해요.
						</p>,
						<p>
							Admins also manage accounts, service keys and assistant settings; users
							do every
							other step. Transcript edits record who made them. If every password is
							forgotten,
							reset one on the PC running the studio with
							<span className="mono"> heimdall-studio user password &lt;name&gt;</span>.
						</p>,
					)}
				</TechNote>
				<TechNote title={t('키는 어디에 저장돼?', 'Where are keys stored?')}>
					{t(
						<p>
							WSL 의 <span className="mono">~/.config/heimdall/.env</span> 에 이 사용자만 읽을 수 있게 저장해요.
							코드 저장소 · 작업 로그에는 남지 않아요.
						</p>,
						<p>
							In <span className="mono">~/.config/heimdall/.env</span> in WSL, readable only by this user. They never
							land in the code repository or job logs.
						</p>,
					)}
					<p>
						{t(
							'작업과 API 서버를 띄울 때 환경변수로 넘겨요. 같은 이름의 환경변수를 직접 넣어 두면 그 값이 먼저예요.',
							'They are passed as environment variables when jobs and the API server start. An environment variable of the same name set by you wins.',
						)}
					</p>
				</TechNote>
				<TechNote title={t('허깅페이스 토큰은 왜 필요해?', 'Why a Hugging Face token?')}>
					{t(
						<p>
							화자 분리 모델(pyannote community-1)은 허깅페이스에서 <b>이용 조건에 동의한 계정</b>만 받을 수 있어요.
							토큰을 넣으면 동의했는지도 같이 확인해요.
						</p>,
						<p>
							The diarization model (pyannote community-1) downloads only
							for <b>accounts that
								accepted its terms</b> on Hugging Face. Saving the token checks
							that too.
						</p>,
					)}
					<p>{t('토큰은 읽기(read) 권한이면 충분해요.', 'A read-only token is enough.')}</p>
				</TechNote>
				<TechNote title={t('도우미는 무엇을 보내?', 'What does the assistant send?')}>
					{t(
						<p>
							묻는 말과 함께 <b>클립 수 · 출처 · 실험 설정 · 점수 · 최근 작업</b> 같은 기록만 보내요.
							음성과 전사 글자는 보내지 않고, 데이터 폴더 경로도 지워서 보내요.
						</p>,
						<p>
							Along with your question, only records such as <b>clip counts, sources,
								experiment
								settings, scores and recent jobs</b>. No audio or transcript text,
							and data folder
							paths are removed.
						</p>,
					)}
					<p>
						{t(
							'도우미는 작업을 직접 돌리지 않아요. 계획 카드를 승인해야 버튼과 같은 방법으로 줄 서요.',
							'The assistant never runs jobs itself. Jobs are queued, the same way as the buttons, only after you approve its plan card.',
						)}
					</p>
				</TechNote>
			</TechNoteGrid>
		</div>
	);
}
