// 검수 규칙이에요. 화면 · API 와 상관없는 계산만 둬요.

import type { ClipCounts, ClipFlag, ClipStatus } from './types';

/** 이 확률보다 낮은 AI 초안 낱말에 주황 밑줄을 쳐요. */
export const LOW_WORD_PROB = 0.6;

/** AI 가 자신 없는 낱말인지 봐요. */
export function isLowWord(prob: number): boolean
{
	return prob < LOW_WORD_PROB;
}

export interface ReviewProgress
{
	/** 사람이 확정한 클립 (확정 + 2차 검수). */
	done: number;
	total: number;
	draft: number;
	/** 정답도 초안도 없는 클립. */
	empty: number;
}

/** 상태별 수로 검수 진행을 셈해요. */
export function reviewProgress(counts: ClipCounts): ReviewProgress
{
	const total = Object.values(counts).reduce<number>((sum, n) => sum + (n ?? 0), 0);
	return {
		done: (counts.confirmed ?? 0) + (counts.reviewed ?? 0),
		total,
		draft: counts.draft ?? 0,
		empty: counts.new ?? 0,
	};
}

/** 품질 표시 하나를 켜거나 꺼요. 같은 표시를 두 번 넣지 않아요. */
export function toggleFlag(flags: readonly ClipFlag[], flag: ClipFlag, on: boolean): ClipFlag[]
{
	const rest = flags.filter((value) => value !== flag);
	return on ? [...rest, flag] : rest;
}

export interface TranscriptUpdate
{
	text: string;
	status: ClipStatus;
	flags: ClipFlag[];
}

/** 확정할 정답이에요. "말 없음" 이면 글자를 지우고 빈 정답으로 남겨요. */
export function confirmedTranscript(text: string, flags: ClipFlag[]): TranscriptUpdate
{
	return { text: flags.includes('silence') ? '' : text.trim(), status: 'confirmed', flags };
}

/** 다음 규칙서 버전 이름이에요 (v1 → v2). 끝이 숫자가 아니면 -2 를 붙여요. */
export function nextVersion(id: string, taken: readonly string[]): string
{
	const match = /^(.*?)(\d+)$/.exec(id);
	const make = (n: number): string => (match ? `${match[1] ?? ''}${n}` : `${id}-${n}`);
	let n = match ? Number(match[2]) + 1 : 2;
	while (taken.includes(make(n)))
	{
		n += 1;
	}
	return make(n);
}

/** 규칙서 원문의 version 줄을 새 버전 이름으로 바꿔요. 없으면 맨 앞에 넣어요. */
export function withVersion(text: string, id: string): string
{
	const line = `version: ${id}`;
	const pattern = /^version:.*$/m;
	return pattern.test(text) ? text.replace(pattern, line) : `${line}\n${text}`;
}
