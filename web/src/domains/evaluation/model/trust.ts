// "이 결과, 믿어도 돼요?" 판정 규칙이에요. 문구까지 여기서 정해서 화면은 그리기만 해요.

import { formatPercent, formatPoints } from '@/shared/lib/format';

import { compare, halfWidth, type Measure, type Pair, TOLERANCE } from './scores';

export type CheckTone = 'success' | 'warning' | 'neutral';

/** 판정 카드 하나예요. */
export interface Check
{
	name: string;
	state: string;
	tone: CheckTone;
	value: string;
	desc: string;
}

/** 화면 맨 위 한 줄 판정이에요. */
export interface Summary
{
	tone: CheckTone;
	title: string;
	detail: string;
}

const WAITING = '[측정 후 표시]';

/** 시드끼리 이만큼 안에 있으면 안정으로 봐요 (1%p). */
const SEED_SPREAD = 0.01;

function waiting(name: string, desc: string): Check
{
	return { name, state: '측정 전', tone: 'neutral', value: WAITING, desc };
}

/** 오차 범위: 원본과 내 모델의 95% 범위가 겹치는지 봐요. */
export function rangeCheck(dev: Pair): Check
{
	const name = '오차 범위';
	if (!dev.mine)
	{
		return waiting(name, '클립을 바꿔 뽑아 여러 번 채점해서 점수가 흔들리는 폭을 재요');
	}
	const value = `${formatPercent(dev.mine.cer)} ±${formatPoints(halfWidth(dev.mine))}`;
	if (!dev.base)
	{
		return { name, state: '원본 채점 전', tone: 'neutral', value, desc: '원본도 채점하면 범위가 겹치는지 봐요' };
	}
	return compare(dev.base, dev.mine) === 'same'
		? { name, state: '겹침', tone: 'warning', value, desc: '원본과 범위가 겹쳐서 차이가 우연일 수 있어요' }
		: { name, state: '확인', tone: 'success', value, desc: '원본과 범위가 겹치지 않아요' };
}

/** 시드 3회: 시드만 바꾼 학습들의 점수가 비슷한지 봐요. */
export function seedCheck(mine: Measure | null): Check
{
	const name = '시드 3회';
	if (!mine)
	{
		return waiting(name, '랜덤 시드만 바꿔 3번 학습해서 점수가 비슷한지 봐요');
	}
	const value = mine.seeds.map(formatPercent).join(' · ');
	if (mine.seeds.length < 3)
	{
		const state = `시드 ${mine.seeds.length}회`;
		return { name, state, tone: 'warning', value, desc: '중요한 비교는 시드 3회 평균으로 해요' };
	}
	const spread = Math.max(...mine.seeds) - Math.min(...mine.seeds);
	return spread <= SEED_SPREAD
		? { name, state: '안정', tone: 'success', value, desc: '시드만 바꾼 결과가 비슷해요' }
		: { name, state: '흔들림', tone: 'warning', value, desc: `시드끼리 ${formatPoints(spread)} 차이나요` };
}

/** 지킴 확인에 쓰는 문구예요. */
export interface HoldWords
{
	ok: string;
	bad: string;
	desc: string;
}

/** 일반 성능 · 긴 파일: 원본보다 0.5%p 넘게 나빠지지 않았는지 봐요. */
export function holdCheck(name: string, pair: Pair, words: HoldWords): Check
{
	if (!pair.base || !pair.mine)
	{
		return waiting(name, words.desc);
	}
	const value = `${formatPercent(pair.base.cer)} → ${formatPercent(pair.mine.cer)}`;
	const held = pair.mine.cer - pair.base.cer <= TOLERANCE;
	return { name, state: held ? words.ok : words.bad, tone: held ? 'success' : 'warning', value, desc: words.desc };
}

/** dev 점수로 화면 맨 위 한 줄 판정을 만들어요. */
export function summarize(dev: Pair): Summary
{
	if (!dev.mine)
	{
		return { tone: 'neutral', title: '아직 내 모델의 dev 점수가 없어요', detail: '빠진 채점을 줄 세우면 원본과 비교해요' };
	}
	const seeds = dev.mine.seeds.length;
	const basis = `dev · 시드 ${seeds}회${seeds > 1 ? ' 평균' : ''}`;
	const mine = formatPercent(dev.mine.cer);
	if (!dev.base)
	{
		return { tone: 'neutral', title: `내 모델 dev CER ${mine} (${basis})`, detail: '원본도 채점하면 얼마나 좋아졌는지 보여줘요' };
	}
	const gap = formatPoints(dev.base.cer - dev.mine.cer);
	const scores = `원본 ${formatPercent(dev.base.cer)} → 내 모델 ${mine}`;
	const verdict = compare(dev.base, dev.mine);
	if (verdict === 'better')
	{
		return { tone: 'success', title: `내 모델이 원본보다 CER ${gap} 낮아요 (${basis})`, detail: scores };
	}
	if (verdict === 'worse')
	{
		return { tone: 'warning', title: `내 모델이 원본보다 CER ${gap} 높아요 (${basis})`, detail: `${scores} · 학습률 · 데이터를 확인해요` };
	}
	return {
		tone: 'neutral',
		title: `원본과 차이가 오차 범위 안이에요 (${basis})`,
		detail: `${scores} · 평가셋을 늘리거나 시드를 3회로 늘려 다시 봐요`,
	};
}
