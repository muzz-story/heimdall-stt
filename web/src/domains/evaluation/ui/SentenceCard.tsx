import './SentenceCard.css';

import { type ReactElement, useState } from 'react';

import { t } from '@/shared/i18n';
import { Button, Card, Checkbox } from '@/shared/ui';

import { useClipResults } from '../hooks/useClipResults';
import { align, sentenceRows } from '../model/sentences';
import type { ClipResult, Score } from '../model/types';

/** 인식 결과에 틀린 글자(밑줄)와 빠뜨린 정답 글자(취소선)를 표시해요. */
function Hypothesis({ result }: { result: ClipResult | undefined }): ReactElement
{
	if (!result)
	{
		return <span className="muted">—</span>;
	}
	if (!result.ref && !result.hyp)
	{
		return <span className="muted">{t('(말 없음)', '(no speech)')}</span>;
	}
	return (
		<span>
			{align(result.ref, result.hyp).map((piece, index) =>
			{
				if (piece.kind === 'wrong')
				{
					return <mark key={index} className="sentences__wrong">{piece.text}</mark>;
				}
				return piece.kind === 'missing'
					? <del key={index} className="sentences__missing">{piece.text}</del>
					: <span key={index}>{piece.text}</span>;
			})}
		</span>
	);
}

function errorsText(result: ClipResult | undefined): string
{
	return result ? t(`틀린 글자 ${result.errors}`, `${result.errors} wrong`) : '—';
}

/** 클립별 기록이 생기기 전 채점이면 다시 채점하는 버튼이에요. */
interface RescoreProps
{
	onRescore: () => void;
	busy: boolean;
}

interface SentenceListProps extends RescoreProps
{
	base: Score;
	mine: Score;
}

function SentenceList({ base, mine, onRescore, busy }: SentenceListProps): ReactElement
{
	const [wrongOnly, setWrongOnly] = useState(false);
	const clips = useClipResults(base.job ?? 0, mine.job ?? 0);
	if (clips.error || !clips.base || !clips.mine)
	{
		return <p className="muted">{clips.error || t('불러오는 중…', 'Loading…')}</p>;
	}
	if (clips.base.length === 0 || clips.mine.length === 0)
	{
		return (
			<div className="sentences__empty">
				<p className="muted">
					{t(
						'이 채점은 문장별 기록을 남기기 전에 했어요. dev 를 다시 채점하면 보여요.',
						'This scoring ran before per-sentence records existed. Score dev again to see them.',
					)}
				</p>
				<Button size="sm" onClick={onRescore} disabled={busy}>{t('문장별로 다시 채점', 'Score again by sentence')}</Button>
			</div>
		);
	}
	const rows = sentenceRows(clips.base, clips.mine)
		.filter((row) => !wrongOnly || (row.mine?.errors ?? 0) > 0);
	return (
		<>
			<Checkbox
				label={t('아직 틀리는 문장만', 'Only sentences still wrong')}
				checked={wrongOnly}
				onChange={() => setWrongOnly(!wrongOnly)}
			/>
			<ul className="sentences">
				{rows.map((row) => (
					<li key={row.clip} className="sentences__row">
						<span className="sentences__label">{t('정답', 'Reference')}</span>
						<span>{row.ref || <span className="muted">{t('(말 없음)', '(no speech)')}</span>}</span>
						<span className="sentences__label">{t('원본', 'Original')}</span>
						<span className="sentences__text">
							<Hypothesis result={row.base} />
							<span className="sentences__count mono">{errorsText(row.base)}</span>
						</span>
						<span className="sentences__label sentences__label--mine">{t('내 모델', 'Yours')}</span>
						<span className="sentences__text">
							<Hypothesis result={row.mine} />
							<span className="sentences__count mono">{errorsText(row.mine)}</span>
						</span>
					</li>
				))}
			</ul>
			{rows.length === 0 && <p className="muted">{t('내 모델이 틀리는 문장이 없어요.', 'Your model gets every sentence right.')}</p>}
		</>
	);
}

interface SentenceCardProps extends RescoreProps
{
	base: Score | undefined;
	mine: Score | undefined;
}

/** dev 문장마다 정답 · 원본 · 내 모델을 나란히 놓고 틀린 글자를 표시해요 (첫 시드 모델 기준). */
export function SentenceCard({ base, mine, ...rescore }: SentenceCardProps): ReactElement
{
	return (
		<Card title={t('문장별로 보기', 'By sentence')}>
			<p className="sentences__lead">
				{t(
					<>
						채점과 같은 기준(규칙서로 정규화한 글자)이에요. <mark className="sentences__wrong">밑줄</mark>은
						틀리거나 더 적은 글자, <del className="sentences__missing">취소선</del>은 빠뜨린 글자예요.
					</>,
					<>
						Same basis as scoring (text normalized by the rulebook). <mark className="sentences__wrong">Underlines</mark>
						{' '}mark wrong or extra characters, <del className="sentences__missing">strikethrough</del> missed ones.
					</>,
				)}
			</p>
			{base && mine
				? (
					<SentenceList
						key={`${base.id}-${mine.id}`}
						base={base}
						mine={mine}
						{...rescore}
					/>
				)
				: <p className="muted">{t('원본과 내 모델의 dev 채점이 끝나면 문장별로 보여줘요.', 'Shown by sentence once dev scoring of the original and your model is done.')}</p>}
		</Card>
	);
}
