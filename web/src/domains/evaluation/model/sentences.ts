// 문장별 비교 규칙이에요: 정답과 인식 결과를 글자 단위로 맞대 어디가 틀렸는지 찾아요.

import type { ClipResult } from './types';

/** 인식 결과 조각이에요. wrong = 틀리거나 더 적은 글자, missing = 빠뜨린 정답 글자. */
export interface Piece
{
	text: string;
	kind: 'same' | 'wrong' | 'missing';
}

/** 앞 i 글자 · 앞 j 글자 사이 편집 거리 표예요 (Levenshtein). */
function distances(ref: readonly string[], hyp: readonly string[]): number[][]
{
	const width = hyp.length + 1;
	const table = Array.from({ length: ref.length + 1 }, () => new Array<number>(width).fill(0));
	table.forEach((row, i) => row.forEach((_, j) =>
	{
		const up = table[i - 1]?.[j] ?? Infinity;
		const left = row[j - 1] ?? Infinity;
		const diagonal = (table[i - 1]?.[j - 1] ?? Infinity) + (ref[i - 1] === hyp[j - 1] ? 0 : 1);
		row[j] = i === 0 || j === 0 ? i + j : Math.min(up + 1, left + 1, diagonal);
	}));
	return table;
}

function push(pieces: Piece[], text: string, kind: Piece['kind']): void
{
	const last = pieces[pieces.length - 1];
	if (last && last.kind === kind)
	{
		last.text = text + last.text;
		return;
	}
	pieces.push({ text, kind });
}

/** 표를 거꾸로 따라갈 한 걸음이에요: 정답 · 인식 결과에서 줄일 글자 수와 조각 종류. */
type Move = [ref: number, hyp: number, kind: Piece['kind']];

function backStep(table: number[][], same: boolean, i: number, j: number): Move
{
	const at = (row: number, column: number): number => table[row]?.[column] ?? Infinity;
	if (i > 0 && j > 0 && at(i, j) === at(i - 1, j - 1) + (same ? 0 : 1))
	{
		return [1, 1, same ? 'same' : 'wrong'];
	}
	return j > 0 && at(i, j) === at(i, j - 1) + 1 ? [0, 1, 'wrong'] : [1, 0, 'missing'];
}

/** 인식 결과를 정답에 맞대 맞은 · 틀린 · 빠진 조각으로 나눠요. CER 과 같은 글자 단위예요. */
export function align(ref: string, hyp: string): Piece[]
{
	const a = [...ref];
	const b = [...hyp];
	const table = distances(a, b);
	const pieces: Piece[] = [];
	let [i, j] = [a.length, b.length];
	while (i > 0 || j > 0)
	{
		const [di, dj, kind] = backStep(table, a[i - 1] === b[j - 1], i, j);
		push(pieces, (kind === 'missing' ? a[i - 1] : b[j - 1]) ?? '', kind);
		[i, j] = [i - di, j - dj];
	}
	return pieces.reverse();
}

/** 같은 클립의 원본 · 내 모델 결과 한 줄이에요. */
export interface SentenceRow
{
	clip: string;
	ref: string;
	base: ClipResult | undefined;
	mine: ClipResult | undefined;
}

/** 두 채점의 클립별 결과를 클립끼리 맞대요. 클립 순서는 내 모델 쪽을 따라요. */
export function sentenceRows(
	base: readonly ClipResult[],
	mine: readonly ClipResult[],
): SentenceRow[]
{
	const byClip = new Map(base.map((result) => [result.clip, result]));
	return mine.map((result) => ({
		clip: result.clip,
		ref: result.ref,
		base: byClip.get(result.clip),
		mine: result,
	}));
}
