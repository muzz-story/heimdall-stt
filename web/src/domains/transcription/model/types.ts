// 전사 · 검수(4단계) 도메인의 모양이에요. 이름은 API · DB 컬럼 그대로 써요.

export type ClipStatus = 'new' | 'draft' | 'confirmed' | 'reviewed';
export type ClipFlag = 'silence' | 'noise' | 'overlap';
/** 클립 목록 필터. all 은 상태를 가리지 않아요. */
export type ClipFilter = ClipStatus | 'all';

export interface Clip
{
	id: string;
	clip: string;
	audio: string;
	text: string;
	speaker: string | null;
	env: string | null;
	source: string;
	start: number;
	end: number;
	status: ClipStatus;
	confidence: number | null;
	/** AI 초안 낱말과 그 낱말의 가장 낮은 토큰 확률. */
	words: [string, number][];
	flags: ClipFlag[];
}

export interface ClipEdit
{
	before: string;
	after: string;
	status: ClipStatus;
	editor: string;
	at: string;
}

export interface ClipDetail extends Clip
{
	edits: ClipEdit[];
}

export interface ClipPage
{
	total: number;
	clips: Clip[];
}

/** 상태별 클립 수. 클립이 없는 상태는 빠져 있어요. */
export type ClipCounts = Partial<Record<ClipStatus, number>>;

export interface Rulebook
{
	id: string;
	text: string;
}
