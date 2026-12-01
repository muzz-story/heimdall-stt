// 서빙(10단계 테스트) 도메인의 모양이에요. 이름은 API 응답 그대로 써요.

/** 서빙 상태: 꺼짐 · 뜨는 중 · 켜짐 · 띄우다 멈춤. */
export type ServerState = 'stopped' | 'starting' | 'running' | 'failed';

export interface ServeModel
{
	name: string;
	default: boolean;
}

/** 서빙 상태예요. managed = 스튜디오가 띄운 서버 (끄기 · 옵션을 알 수 있어요). */
export interface ServerStatus
{
	state: ServerState;
	managed: boolean;
	diarize: boolean | null;
	device: string | null;
	models: ServeModel[];
	error: string | null;
	url: string;
}

/** 말한 구간 하나예요 (초 단위). 화자 분리를 켜면 speaker 가 붙어요. */
export interface Segment
{
	start: number;
	end: number;
	text: string;
	speaker: string | null;
}

/** 바로 테스트 결과예요. seconds 는 스튜디오가 잰 처리 시간이에요. */
export interface Transcript
{
	model: string;
	language: string;
	duration: number;
	text: string;
	segments: Segment[];
	hotwords: string[];
	seconds: number;
}
