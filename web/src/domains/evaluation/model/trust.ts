// "이 결과, 믿어도 돼요?" 판정 규칙이에요. 문구까지 여기서 정해서 화면은 그리기만 해요.

import { t } from '@/shared/i18n';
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

const WAITING = t('[측정 후 표시]', '[shown once measured]');

/** 시드끼리 이만큼 안에 있으면 안정으로 봐요 (1%p). */
const SEED_SPREAD = 0.01;

function waiting(name: string, desc: string): Check
{
	return { name, state: t('측정 전', 'Not measured'), tone: 'neutral', value: WAITING, desc };
}

/** 오차 범위: 원본과 내 모델의 95% 범위가 겹치는지 봐요. */
export function rangeCheck(dev: Pair): Check
{
	const name = t('오차 범위', 'Error range');
	if (!dev.mine)
	{
		return waiting(name, t('클립을 바꿔 뽑아 여러 번 채점해서 점수가 흔들리는 폭을 재요', 'Resamples clips and scores many times to measure how much the score moves'));
	}
	const value = `${formatPercent(dev.mine.cer)} ±${formatPoints(halfWidth(dev.mine))}`;
	if (!dev.base)
	{
		return {
			name, state: t('원본 채점 전', 'Original not scored'), tone: 'neutral', value,
			desc: t('원본도 채점하면 범위가 겹치는지 봐요', 'Score the original too to see whether the ranges overlap'),
		};
	}
	return compare(dev.base, dev.mine) === 'same'
		? {
			name, state: t('겹침', 'Overlaps'), tone: 'warning', value,
			desc: t('원본과 범위가 겹쳐서 차이가 우연일 수 있어요', 'Overlaps the original\'s range, so the difference may be chance'),
		}
		: { name, state: t('확인', 'Clear'), tone: 'success', value, desc: t('원본과 범위가 겹치지 않아요', 'No overlap with the original\'s range') };
}

/** 시드 3회: 시드만 바꾼 학습들의 점수가 비슷한지 봐요. */
export function seedCheck(mine: Measure | null): Check
{
	const name = t('시드 3회', '3 seeds');
	if (!mine)
	{
		return waiting(name, t('랜덤 시드만 바꿔 3번 학습해서 점수가 비슷한지 봐요', 'Trains 3 times with only the random seed changed to see whether scores agree'));
	}
	const value = mine.seeds.map(formatPercent).join(' · ');
	if (mine.seeds.length < 3)
	{
		const state = t(`시드 ${mine.seeds.length}회`, `${mine.seeds.length} seed(s)`);
		return { name, state, tone: 'warning', value, desc: t('중요한 비교는 시드 3회 평균으로 해요', 'Use the mean of 3 seeds for important comparisons') };
	}
	const spread = Math.max(...mine.seeds) - Math.min(...mine.seeds);
	return spread <= SEED_SPREAD
		? { name, state: t('안정', 'Stable'), tone: 'success', value, desc: t('시드만 바꾼 결과가 비슷해요', 'Seed-only changes give similar results') }
		: {
			name, state: t('흔들림', 'Unstable'), tone: 'warning', value,
			desc: t(`시드끼리 ${formatPoints(spread)} 차이나요`, `Seeds differ by ${formatPoints(spread)}`),
		};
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
		return {
			tone: 'neutral',
			title: t('아직 내 모델의 dev 점수가 없어요', 'No dev score for your model yet'),
			detail: t('빠진 채점을 줄 세우면 원본과 비교해요', 'Queue the missing scores to compare with the original'),
		};
	}
	const seeds = dev.mine.seeds.length;
	const basis = t(`dev · 시드 ${seeds}회${seeds > 1 ? ' 평균' : ''}`, `dev · ${seeds} seed${seeds > 1 ? 's, mean' : ''}`);
	const mine = formatPercent(dev.mine.cer);
	if (!dev.base)
	{
		return {
			tone: 'neutral',
			title: t(`내 모델 dev CER ${mine} (${basis})`, `Your model's dev CER ${mine} (${basis})`),
			detail: t('원본도 채점하면 얼마나 좋아졌는지 보여줘요', 'Score the original too to see how much it improved'),
		};
	}
	const gap = formatPoints(dev.base.cer - dev.mine.cer);
	const scores = t(`원본 ${formatPercent(dev.base.cer)} → 내 모델 ${mine}`, `original ${formatPercent(dev.base.cer)} → yours ${mine}`);
	const verdict = compare(dev.base, dev.mine);
	if (verdict === 'better')
	{
		return { tone: 'success', title: t(`내 모델이 원본보다 CER ${gap} 낮아요 (${basis})`, `Your model's CER is ${gap} lower than the original (${basis})`), detail: scores };
	}
	if (verdict === 'worse')
	{
		return {
			tone: 'warning',
			title: t(`내 모델이 원본보다 CER ${gap} 높아요 (${basis})`, `Your model's CER is ${gap} higher than the original (${basis})`),
			detail: `${scores} · ${t('학습률 · 데이터를 확인해요', 'check the learning rate and data')}`,
		};
	}
	return {
		tone: 'neutral',
		title: t(`원본과 차이가 오차 범위 안이에요 (${basis})`, `The difference from the original is within the error range (${basis})`),
		detail: `${scores} · ${t('평가셋을 늘리거나 시드를 3회로 늘려 다시 봐요', 'grow the eval set or use 3 seeds and check again')}`,
	};
}
