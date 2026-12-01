// 환경(1단계) 도메인의 모양이에요. 이름은 API 응답 그대로 써요.

export interface Gpu
{
	name: string;
	vram_gb: number;
	free_gb: number;
	/** cuda = NVIDIA, mps = Apple GPU (vram_gb · free_gb 가 통합 메모리예요). */
	kind: 'cuda' | 'mps';
	/** 프리셋에 필요한 메모리 배수. Apple GPU 는 fp32 라 2예요. */
	memory_factor: number;
	driver: string;
	/** 지금 빈 VRAM 으로 돌릴 수 있는 프리셋 키. */
	presets: string[];
}

export interface Env
{
	gpus: Gpu[];
	data_root: string;
	disk_free_gb: number;
	python: string;
	/** platform.system(): Linux · Darwin(macOS) 등. */
	os: string;
	/** 스튜디오가 WSL 안에서 도는지. */
	wsl: boolean;
	/** 패키지 → 설치된 버전 (없으면 null). */
	packages: Record<string, string | null>;
	/** 프리셋 키 → 필요한 빈 VRAM(GB, turbo 기준). */
	preset_vram_gb: Record<string, number>;
}

/** 키를 넣은 곳이에요. env = 환경변수(먼저 씀), file = 설정 화면에서 넣음. */
export type KeySource = 'env' | 'file' | null;

/** 화면에서 넣을 수 있는 외부 서비스 키예요. 값은 API 가 돌려주지 않아요. */
export interface Key
{
	name: string;
	label: string;
	url: string;
	used: string;
	source: KeySource;
}

/** 키 확인 한 줄이에요 (토큰 · 저장소마다). */
export interface KeyCheck
{
	label: string;
	ok: boolean;
	message: string;
	url: string | null;
}

/** 넣거나 다시 확인한 뒤의 키예요. */
export interface CheckedKey extends Key
{
	checks: KeyCheck[];
}

export type Role = 'admin' | 'member';

/** 로그인한 사용자예요. */
export interface AuthUser
{
	id: number;
	name: string;
	/** admin = 사용자 · 키 · 도우미 설정까지, member = 나머지 모든 단계. */
	role: Role;
}

/** 로그인 상태예요 (`GET /api/auth`). */
export interface AuthState
{
	/** 계정이 하나라도 있는지. 있으면 이 PC 에서도 로그인해야 써요. */
	has_users: boolean;
	/** 이 브라우저가 로그인했는지 (HttpOnly 세션 쿠키). */
	signed_in: boolean;
	user: AuthUser | null;
	/** 스튜디오가 도는 PC 에서 열었는지. 첫 관리자는 여기서만 만들어요. */
	local: boolean;
}

/** 사용자 목록 한 줄이에요 (관리자만 봐요). */
export interface UserRow extends AuthUser
{
	created: string;
	last_login: string | null;
}

/** 처음부터 다시 하면 지워질 것이에요 (테이블별 줄 수 · 데이터 폴더 이름 · 지금 못 하는 이유). */
export interface ResetPreview
{
	rows: Record<string, number>;
	folders: string[];
	blocked: string | null;
}

/** 스튜디오 언어 (Whisper 언어 코드)와 고를 수 있는 언어예요. */
export interface LanguageSetting
{
	language: string;
	choices: { code: string; name: string }[];
}
