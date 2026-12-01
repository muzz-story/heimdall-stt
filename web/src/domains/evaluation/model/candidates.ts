// 6단계 후보 베이스 모델과 사전 테스트(Scout) 규칙이에요.

import { candidateScore } from './scores';
import type { EvaluateRequest, Score } from './types';

/** 이 PC(8GB GPU 기준, 학습에 약 6GB)에서 학습할 수 있는 정도예요. */
export type Fit = 'full' | 'partial' | 'cloud';

export interface Candidate
{
	/** 허깅페이스 이름. 채점 기록의 model 과 같아요. */
	name: string;
	size: string;
	fit: Fit;
	train: string;
	cpu: string;
	/** 사전 테스트로 한 번에 재는 후보예요. */
	scout: boolean;
	recommended: boolean;
}

export const CANDIDATES: readonly Candidate[] = [
	{
		name: 'openai/whisper-tiny', size: '39M', fit: 'full', train: '전체 학습 가능',
		cpu: '아주 빠름', scout: false, recommended: false,
	},
	{
		name: 'openai/whisper-base', size: '74M', fit: 'full', train: '전체 학습 가능',
		cpu: '아주 빠름', scout: false, recommended: false,
	},
	{
		name: 'openai/whisper-small', size: '244M', fit: 'full', train: '전체 학습 가능',
		cpu: '빠름 · 실시간 후보', scout: true, recommended: false,
	},
	{
		name: 'openai/whisper-medium', size: '769M', fit: 'partial', train: 'LoRA 빠듯',
		cpu: '느림', scout: false, recommended: false,
	},
	{
		name: 'openai/whisper-large-v3-turbo', size: '809M', fit: 'partial', train: '디코더 · LoRA',
		cpu: '보통 · 파일 전사 OK', scout: true, recommended: true,
	},
	{
		name: 'openai/whisper-large-v3', size: '1.55B', fit: 'cloud', train: '클라우드 필요',
		cpu: '느림', scout: true, recommended: false,
	},
];

/** 사전 테스트로 아직 안 잰 후보의 dev 채점 요청이에요. 재는 중인 후보는 빼요. */
export function scoutRequests(
	scores: readonly Score[],
	names: readonly string[],
	busy: ReadonlySet<string>,
	target: { evalset: string; rulebook: string },
): EvaluateRequest[]
{
	return names
		.filter((name) => !busy.has(name) && !candidateScore(scores, name, target.evalset))
		.map((name) => ({ model: name, split: 'dev', ...target }));
}
