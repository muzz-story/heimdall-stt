import { api } from '@/shared/api/http';

import type { ServerStatus, Transcript } from '../model/types';

/** 서빙 상태를 읽어요. */
export function fetchServer(): Promise<ServerStatus>
{
	return api<ServerStatus>('/serve');
}

/** 데이터 폴더의 models/ 로 서빙을 띄워요. */
export function startServer(diarize: boolean): Promise<ServerStatus>
{
	return api<ServerStatus>('/serve/start', { method: 'POST', body: JSON.stringify({ diarize }) });
}

/** 스튜디오가 띄운 서빙을 꺼요. */
export function stopServer(): Promise<ServerStatus>
{
	return api<ServerStatus>('/serve/stop', { method: 'POST' });
}

/** 음성 파일을 서빙으로 받아써요. 용어 사전은 스튜디오가 hotwords 로 붙여요. */
export function transcribe(file: File, model: string, diarize: boolean): Promise<Transcript>
{
	const form = new FormData();
	form.append('file', file);
	form.append('model', model);
	form.append('diarize', String(diarize));
	return api<Transcript>('/serve/transcribe', { method: 'POST', body: form });
}

/** 용어 사전을 읽어요. */
export function fetchTerms(): Promise<string[]>
{
	return api<string[]>('/terms');
}

/** 용어를 넣어요. 바뀐 사전을 돌려줘요. */
export function addTerm(term: string): Promise<string[]>
{
	return api<string[]>('/terms', { method: 'POST', body: JSON.stringify({ term }) });
}

/** 용어를 빼요. 바뀐 사전을 돌려줘요. */
export function deleteTerm(term: string): Promise<string[]>
{
	return api<string[]>(`/terms/${encodeURIComponent(term)}`, { method: 'DELETE' });
}
