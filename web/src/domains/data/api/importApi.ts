import { api } from '@/shared/api/http';

import type { HubPlan, Source, SourceKind } from '../model/sources';

/** 출처 장부와 출처마다 가져온 양이에요. */
export function fetchSources(): Promise<Record<string, Source>>
{
	return api<Record<string, Source>>('/sources');
}

export interface SourceInput
{
	id: string;
	kind: SourceKind;
	license: string;
	upload: boolean;
	publish: 'include' | 'exclude';
}

/** 출처 장부에 출처를 더해요. 같은 id 면 내용을 바꿔요. */
export function addSource(source: SourceInput): Promise<{ id: string }>
{
	return api<{ id: string }>('/sources', { method: 'POST', body: JSON.stringify(source) });
}

/** 녹음 파일을 올려요. 돌려준 폴더로 가져오기를 줄 세워요. */
export function uploadFiles(files: readonly File[]): Promise<{ folder: string; files: number }>
{
	const body = new FormData();
	files.forEach((file) => body.append('files', file));
	return api<{ folder: string; files: number }>('/uploads', { method: 'POST', body });
}

export interface FolderImport
{
	folder: string;
	source: string;
	speaker: string;
	env: string;
	consent: boolean;
}

/** 폴더(올린 파일 폴더나 WSL 경로)의 녹음 가져오기를 줄 세워요. */
export function importFolder(request: FolderImport): Promise<{ job: number }>
{
	return api<{ job: number }>('/imports', { method: 'POST', body: JSON.stringify(request) });
}

export interface HubImport
{
	repo: string;
	split: string;
	source: string;
	env: string;
	/** 정답 열 이름. 비우면 text · sentence · transcription … 순서로 찾아요. */
	text_column: string;
	/** 화자 열 이름. 비우면 speaker_id · client_id 를 찾고, 없으면 파일마다 화자 하나. */
	speaker_column: string;
	/** 앞에서 이만큼의 parquet 파일만 (0 이면 전부). */
	max_files: number;
}

/** 받기 전에 보는 양이에요: split 크기 · 고른 만큼 받을 크기 · 디스크 어림 · 남은 공간. */
export function fetchHubPlan(repo: string, split: string, maxFiles: number): Promise<HubPlan>
{
	const query = new URLSearchParams({ repo, split, max_files: String(maxFiles) });
	return api<HubPlan>(`/imports/hf/plan?${query.toString()}`);
}

/** 허깅페이스 공개 데이터셋 가져오기를 줄 세워요. */
export function importHub(request: HubImport): Promise<{ job: number }>
{
	return api<{ job: number }>('/imports/hf', { method: 'POST', body: JSON.stringify(request) });
}
