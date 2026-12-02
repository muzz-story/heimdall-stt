import {
	type FormEvent,
	type KeyboardEvent,
	type ReactElement,
	useCallback,
	useEffect,
	useState,
} from 'react';

import { errorText } from '@/shared/api/http';
import { t } from '@/shared/i18n';
import { Alert, Badge, Button, Card, Field } from '@/shared/ui';

import {
	CHATGPT_LOGIN_URL,
	chatgptLogout,
	fetchAssistant,
	saveAssistant,
	sendLoginCode,
	startCliLogin,
} from '../api/assistantApi';
import type { AssistantState, AuthMode, Choice, ProviderId, ProviderInfo } from '../model/types';
import './AssistantSettings.css';

const AUTH_LABELS: [AuthMode, string][] = [['key', t('API 키', 'API key')], ['oauth', t('OAuth 로그인', 'OAuth sign-in')]];

/** 모델 고르기에서 '직접 입력' 을 뜻하는 값이에요 (모델 이름에는 쓸 수 없는 글자예요). */
const TYPE_MODEL = ' type';

/** 공급자마다 OAuth 로그인 안내예요 (무엇으로 승인하고 · 무엇으로 과금되는지). */
const OAUTH_NOTES: Record<ProviderId, string> = {
	anthropic: t(
		'Anthropic Console 계정으로 승인하고, 승인 뒤 나온 코드를 붙여 넣어요. '
		+ '사용량은 Console 조직에서 나가요. 스튜디오 API 가 도는 곳에 ant 가 있어야 해요 (README).',
		'Approve with your Anthropic Console account and paste the code shown afterwards. '
		+ 'Usage is billed to the Console organization. The ant CLI must be where the studio API runs (README).',
	),
	gemini: t(
		'Google 계정으로 승인하고, 승인 뒤 나온 코드를 붙여 넣어요. Vertex AI 로 불러서 아래에 '
		+ 'Vertex AI 를 켠 Google Cloud 프로젝트 id 를 넣어요. 사용량은 그 프로젝트에서 나가요. '
		+ '스튜디오 API 가 도는 곳에 gcloud 가 있어야 해요 (README).',
		'Approve with your Google account and paste the code shown afterwards. Calls go through Vertex AI, '
		+ 'so enter below the id of a Google Cloud project with Vertex AI on; usage is billed there. '
		+ 'gcloud must be where the studio API runs (README).',
	),
	openai: t(
		'ChatGPT Plus · Pro 계정으로 승인하면 API 키 없이 플랜 사용량으로 불러요. 승인하면 '
		+ '127.0.0.1 로 돌아와서, 스튜디오가 도는 PC 의 브라우저(Windows · Mac)에서 열어요.',
		'Approving with a ChatGPT Plus or Pro account uses your plan instead of an API key. Approval returns to '
		+ '127.0.0.1, so open it in a browser on the PC running the studio (Windows or Mac).',
	),
};

interface HelpProps
{
	info: ProviderInfo;
	onChanged: () => void;
}

/** Claude · Gemini 로그인: 새 창에서 승인하고, 받은 코드를 붙여 넣으면 스튜디오가 끝내요. */
function CliLogin({ info, onChanged }: HelpProps): ReactElement
{
	const [url, setUrl] = useState('');
	const [code, setCode] = useState('');
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState('');
	const run = (work: Promise<void>): void =>
	{
		setBusy(true);
		setError('');
		work.catch((reason: unknown) => setError(errorText(reason))).finally(() => setBusy(false));
	};
	const begin = (): void => run(startCliLogin(info.id).then((reply) =>
	{
		setUrl(reply.url);
		setCode('');
		window.open(reply.url, '_blank', 'noopener');
	}));
	// 설정 폼 안이라 form 을 겹치지 않고, Enter 가 바깥 '저장' 으로 가지 않게 여기서 받아요
	const finish = (event?: KeyboardEvent): void =>
	{
		if (event && event.key !== 'Enter')
		{
			return;
		}
		event?.preventDefault();
		if (busy || !code.trim())
		{
			return;
		}
		// 한 번 넘긴 코드로 CLI 가 끝나서, 실패해도 다시 로그인부터 해요
		run(sendLoginCode(info.id, code.trim()).finally(() => setUrl('')).then(onChanged));
	};
	return (
		<>
			<div className="assistant-settings__actions">
				<Button variant={url ? 'secondary' : 'primary'} disabled={busy} onClick={begin}>
					{info.oauth.signed_in ? t('다시 로그인', 'Sign in again') : t('브라우저로 로그인', 'Sign in with browser')}
				</Button>
				<Button disabled={busy} onClick={onChanged}>{t('다시 확인', 'Check again')}</Button>
			</div>
			{url && (
				<div className="assistant-settings__code">
					<p className="muted">
						{t(
							'새 창에서 승인한 뒤 나온 코드를 붙여 넣어요. 창이 안 열렸으면 ',
							'Approve in the new window and paste the code shown. If no window opened, ',
						)}
						<a href={url} target="_blank" rel="noreferrer">{t('여기서 열어요', 'open it here')}</a>.
					</p>
					<Field label={t('승인 코드', 'Approval code')}>
						<input
							value={code}
							spellCheck={false}
							autoComplete="off"
							onChange={(event) => setCode(event.target.value)}
							onKeyDown={finish}
						/>
					</Field>
					<Button variant="primary" disabled={busy || !code.trim()} onClick={() => finish()}>
						{t('로그인 끝내기', 'Finish sign-in')}
					</Button>
				</div>
			)}
			{error && <Alert>{error}</Alert>}
		</>
	);
}

/** OpenAI 로그인: 새 창에서 ChatGPT 로 승인하면 스튜디오로 돌아와요. */
function ChatgptLogin({ info, onChanged }: HelpProps): ReactElement
{
	const [error, setError] = useState('');
	const logout = (): void =>
	{
		chatgptLogout().then(onChanged).catch((reason: unknown) => setError(errorText(reason)));
	};
	return (
		<>
			<div className="assistant-settings__actions">
				<a
					className="button button--primary button--md"
					href={CHATGPT_LOGIN_URL}
					target="_blank"
					rel="noreferrer"
				>
					{info.oauth.signed_in ? t('ChatGPT 로 다시 로그인', 'Sign in with ChatGPT again') : t('ChatGPT 로 로그인', 'Sign in with ChatGPT')}
				</a>
				{info.oauth.signed_in && <Button onClick={logout}>{t('로그아웃', 'Sign out')}</Button>}
				<Button onClick={onChanged}>{t('다시 확인', 'Check again')}</Button>
			</div>
			{error && <Alert>{error}</Alert>}
		</>
	);
}

/** 고른 공급자의 OAuth 로그인 상태와 로그인 버튼이에요. */
function OAuthHelp({ info, onChanged }: HelpProps): ReactElement
{
	const ready = info.oauth.ready;
	return (
		<div className="assistant-settings__oauth">
			<p>
				<Badge tone={ready ? 'success' : 'neutral'}>{ready ? t('로그인됨', 'Signed in') : t('로그인 필요', 'Sign-in needed')}</Badge>
				{' '}<span className="muted">{info.oauth.detail}</span>
			</p>
			<p className="muted">{OAUTH_NOTES[info.id]}</p>
			{info.id === 'openai'
				? <ChatgptLogin info={info} onChanged={onChanged} />
				: <CliLogin key={info.id} info={info} onChanged={onChanged} />}
		</div>
	);
}

interface ModelProps
{
	/** 추천 모델 (공급자 정보가 아직 없으면 비어요). */
	models?: string[];
	model: string;
	onChange: (model: string) => void;
}

/** 모델 고르기: 추천 모델 중 하나, 또는 '직접 입력' 으로 목록에 없는 이름. */
function ModelField({ models = [], model, onChange }: ModelProps): ReactElement
{
	const [typing, setTyping] = useState(!models.includes(model));
	const pick = (value: string): void =>
	{
		setTyping(value === TYPE_MODEL);
		onChange(value === TYPE_MODEL ? '' : value);
	};
	return (
		<>
			<Field label={t('모델', 'Model')}>
				<select
					value={typing ? TYPE_MODEL : model}
					onChange={(event) => pick(event.target.value)}
				>
					{models.map((name) => <option key={name} value={name}>{name}</option>)}
					<option value={TYPE_MODEL}>{t('직접 입력…', 'Type a name…')}</option>
				</select>
			</Field>
			{typing && (
				<Field label={t('모델 이름', 'Model name')} hint={t('목록에 없는 모델 이름 (예: 새로 나온 모델)', 'A model not in the list (for example a new release)')}>
					<input
						value={model}
						spellCheck={false}
						onChange={(event) => onChange(event.target.value)}
					/>
				</Field>
			)}
		</>
	);
}

interface FormProps
{
	state: AssistantState;
	onSaved: (next: AssistantState) => void;
	onChanged: () => void;
}

interface VertexProps
{
	choice: Choice;
	onChange: (next: Choice) => void;
}

function VertexFields({ choice, onChange }: VertexProps): ReactElement
{
	return (
		<>
			<Field label={t('Google Cloud 프로젝트 id', 'Google Cloud project id')} hint={t('Vertex AI API 를 켠 프로젝트', 'A project with the Vertex AI API on')}>
				<input
					value={choice.project}
					spellCheck={false}
					onChange={(event) =>
						onChange({ ...choice, project: event.target.value.trim() })}
				/>
			</Field>
			<Field label={t('지역', 'Region')} hint={t('기본 global', 'Default global')}>
				<input
					value={choice.location}
					spellCheck={false}
					onChange={(event) =>
						onChange({ ...choice, location: event.target.value.trim() })}
				/>
			</Field>
		</>
	);
}

function ChoiceForm({ state, onSaved, onChanged }: FormProps): ReactElement
{
	const { provider, model, auth, project, location } = state;
	const [choice, setChoice] = useState<Choice>({ provider, model, auth, project, location });
	const [error, setError] = useState('');
	const info = state.providers.find((item) => item.id === choice.provider);
	const pick = (provider: ProviderId): void =>
	{
		const first = state.providers.find((item) => item.id === provider)?.models[0] ?? '';
		setChoice({ ...choice, provider, model: first });
	};
	const submit = (event: FormEvent): void =>
	{
		event.preventDefault();
		setError('');
		saveAssistant({ ...choice, model: choice.model.trim() })
			.then(onSaved)
			.catch((reason: unknown) => setError(errorText(reason)));
	};
	return (
		<form className="assistant-settings__form" onSubmit={submit}>
			<div className="assistant-settings__fields">
				<Field label={t('공급자', 'Provider')}>
					<select
						value={choice.provider}
						onChange={(event) => pick(event.target.value as ProviderId)}
					>
						{state.providers.map(({ id, label }) => (
							<option key={id} value={id}>{label}</option>
						))}
					</select>
				</Field>
				<Field label={t('로그인 방법', 'Sign-in method')}>
					<select
						value={choice.auth}
						onChange={(event) =>
							setChoice({ ...choice, auth: event.target.value as AuthMode })}
					>
						{AUTH_LABELS.map(([value, label]) => (
							<option key={value} value={value}>{label}</option>
						))}
					</select>
				</Field>
				<ModelField
					key={choice.provider}
					models={info?.models}
					model={choice.model}
					onChange={(next) => setChoice({ ...choice, model: next })}
				/>
				{choice.provider === 'gemini' && choice.auth === 'oauth' && (
					<VertexFields choice={choice} onChange={setChoice} />
				)}
			</div>
			<div className="assistant-settings__save">
				<Button variant="primary" type="submit" disabled={!choice.model.trim()}>{t('저장', 'Save')}</Button>
			</div>
			{error && <Alert>{error}</Alert>}
			{choice.auth === 'key' && info && !info.key_set && (
				<p className="muted">
					{t(
						`아래 ${info.label.split(' ')[0]} API 키 카드에서 키를 넣어요.`,
						`Enter the key in the ${info.label.split(' ')[0]} API key card below.`,
					)}
				</p>
			)}
			{choice.auth === 'oauth' && info && <OAuthHelp info={info} onChanged={onChanged} />}
		</form>
	);
}

/** 설정 화면의 도우미 카드예요: 공급자 · 모델 · 로그인 방법(API 키 · OAuth) 고르기. */
export function AssistantSettings({ refresh }: { refresh: unknown }): ReactElement
{
	const [state, setState] = useState<AssistantState | null>(null);
	const [error, setError] = useState('');
	const reload = useCallback((): void =>
	{
		fetchAssistant().then(setState).catch((reason: unknown) => setError(errorText(reason)));
	}, []);
	useEffect(reload, [reload, refresh]);
	const badge = state?.ready
		? <Badge tone="success">{t('쓸 수 있어요', 'Ready')}</Badge>
		: <Badge tone="neutral">{t('키 · 로그인 없음 · 꺼짐', 'No key or sign-in · off')}</Badge>;
	return (
		<Card title={t('도우미 (선택)', 'Assistant (optional)')} aside={badge}>
			<p className="muted">
				{t(
					'오른쪽 도우미 패널이 쓸 공급자 · 모델 · 로그인 방법이에요. 음성 · 전사 글자는 보내지 않고, 클립 수 · 실험 · 점수 같은 기록만 보내요. 작업은 승인해야 줄 서요.',
					'Provider, model and sign-in method for the assistant panel on the right. No audio or transcript text is sent, only records such as clip counts, experiments and scores. Jobs are queued only after you approve.',
				)}
			</p>
			{error && <Alert>{error}</Alert>}
			{state && (
				<ChoiceForm
					key={`${state.provider}-${state.model}-${state.auth}`}
					state={state}
					onSaved={setState}
					onChanged={reload}
				/>
			)}
		</Card>
	);
}
