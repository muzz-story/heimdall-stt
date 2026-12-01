export type ProviderId = 'anthropic' | 'openai' | 'gemini';

/** 도우미 공급자 하나예요 (`GET /api/assistant`). */
export interface ProviderInfo
{
	id: ProviderId;
	label: string;
	/** 설정 화면의 키 이름. */
	key: string;
	/** 고르기 쉬운 모델 이름. 첫 번째가 기본이에요. */
	models: string[];
	key_set: boolean;
	/** OAuth 로그인 상태 (Claude: ant · Gemini: gcloud · OpenAI: ChatGPT). */
	oauth: { ready: boolean; signed_in: boolean; detail: string };
}

/** 로그인 방법: API 키 또는 공급자 OAuth 로그인. */
export type AuthMode = 'key' | 'oauth';

/** 저장할 도우미 설정이에요. project · location 은 Gemini OAuth(Vertex AI) 에만 써요. */
export interface Choice
{
	provider: ProviderId;
	model: string;
	auth: AuthMode;
	project: string;
	location: string;
}

/** 고른 공급자 · 모델 · 로그인 방법과 공급자 목록이에요. */
export interface AssistantState extends Choice
{
	/** 고른 방법으로 쓸 수 있는지 (키를 넣었거나 로그인했는지). */
	ready: boolean;
	providers: ProviderInfo[];
}

/** 도우미가 낸 작업 계획이에요. 승인하면 POST /api/jobs 로 줄 세워요. */
export interface Plan
{
	kind: string;
	input: Record<string, unknown>;
	summary: string;
}

/** 도우미 답이에요. */
export interface ChatReply
{
	text: string;
	plans: Plan[];
	/** 형식이 맞지 않아 뺀 계획의 이유. */
	dropped: string[];
	provider: ProviderId;
	model: string;
}

/** 계획 하나의 처리: 아직 · 줄 세운 작업 id · 안 함. */
export type PlanState = 'open' | 'skipped' | number;

/** 대화 한 줄이에요. 도우미 줄에는 계획과 처리가 같이 있어요. */
export interface Message
{
	role: 'user' | 'assistant';
	text: string;
	plans: Plan[];
	states: PlanState[];
	dropped: string[];
}
