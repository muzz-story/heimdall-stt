import './SettingsPage.css';

import { type ReactElement, type ReactNode, useEffect, useState } from 'react';

import { AssistantSettings } from '@/domains/assistant';
import { errorText } from '@/shared/api/http';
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
		<Section title="외부 서비스 키" note="화자 분리 모델 · 도우미(LLM) 키예요. 넣은 값은 이 PC 에만 두고 다시 보여주지 않아요.">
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
		<Section title="계정" note="스튜디오에 들어오는 사람과 역할이에요.">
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
			<PageHeader step="설정" title="설정">
				계정과 역할, 언어, 도우미, 외부 서비스 키를 정해요.
			</PageHeader>
			{auth && <AccountSection auth={auth} />}
			{auth && !admin && (
				<Alert tone="info">언어 · 도우미 · 외부 서비스 키 · 사용자는 관리자가 정해요.</Alert>
			)}
			{admin && (
				<Section title="언어" note="학습 · 초안 · 채점 · 받아쓰기에 쓰는 언어예요. Whisper 가 아는 약 100개 언어에서 골라요.">
					<LanguageCard />
				</Section>
			)}
			{admin && (
				<Section title="도우미" note="오른쪽 도우미 패널이 쓸 공급자 · 모델 · 로그인 방법이에요.">
					<AssistantSettings refresh={keysChanged} />
				</Section>
			)}
			{admin && <KeysSection onChanged={() => setKeysChanged((count) => count + 1)} />}
			{admin && (
				<Section title="초기화" note="데이터 · 기록 · 로그를 모두 지우고 처음부터 다시 시작해요. 설정은 남아요.">
					<ResetCard />
				</Section>
			)}
			<TechNoteGrid>
				<TechNote title="계정은 어떻게 지켜?">
					<p>
						비밀번호는 원문 없이 scrypt 해시로만 DB 에 두고, 로그인은 자바스크립트가 읽을 수 없는 쿠키(HttpOnly)로
						유지해요. 한 주소에서 1분에 5번 틀리면 잠시 막아요.
					</p>
					<p>
						관리자는 계정 · 외부 서비스 키 · 도우미 설정까지, 사용자는 나머지 모든 단계를 해요. 전사를 고치면 고친
						사람 이름이 이력에 남아요. 비밀번호를 모두 잊으면 스튜디오가 도는 PC 에서
						<span className="mono"> heimdall-studio user password &lt;아이디&gt;</span> 으로 다시 정해요.
					</p>
				</TechNote>
				<TechNote title="키는 어디에 저장돼?">
					<p>
						WSL 의 <span className="mono">~/.config/heimdall/.env</span> 에 이 사용자만 읽을 수 있게 저장해요.
						코드 저장소 · 작업 로그에는 남지 않아요.
					</p>
					<p>작업과 API 서버를 띄울 때 환경변수로 넘겨요. 같은 이름의 환경변수를 직접 넣어 두면 그 값이 먼저예요.</p>
				</TechNote>
				<TechNote title="허깅페이스 토큰은 왜 필요해?">
					<p>
						화자 분리 모델(pyannote community-1)은 허깅페이스에서 <b>이용 조건에 동의한 계정</b>만 받을 수 있어요.
						토큰을 넣으면 동의했는지도 같이 확인해요.
					</p>
					<p>토큰은 읽기(read) 권한이면 충분해요.</p>
				</TechNote>
				<TechNote title="도우미는 무엇을 보내?">
					<p>
						묻는 말과 함께 <b>클립 수 · 출처 · 실험 설정 · 점수 · 최근 작업</b> 같은 기록만 보내요.
						음성과 전사 글자는 보내지 않고, 데이터 폴더 경로도 지워서 보내요.
					</p>
					<p>도우미는 작업을 직접 돌리지 않아요. 계획 카드를 승인해야 버튼과 같은 방법으로 줄 서요.</p>
				</TechNote>
			</TechNoteGrid>
		</div>
	);
}
