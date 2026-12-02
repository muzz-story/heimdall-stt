import './ReviewPage.css';

import { type ReactElement, useCallback, useState } from 'react';

import { t } from '@/shared/i18n';
import { Card, PageHeader } from '@/shared/ui';

import { useClipCounts } from '../hooks/useClipCounts';
import { useClips } from '../hooks/useClips';
import type { ClipDetail, ClipFilter } from '../model/types';
import { ClipEditor } from './ClipEditor';
import { ClipList } from './ClipList';
import { LowWord } from './DraftWords';
import { ReviewNotes } from './ReviewNotes';
import { ReviewProgress } from './ReviewProgress';
import { RulebookCard } from './RulebookCard';

/** 4단계 전사 · 검수: AI 초안을 듣고 고쳐서 확정해요. 자신 없는 클립부터 보여줘요. */
export function ReviewPage(): ReactElement
{
	const [filter, setFilter] = useState<ClipFilter>('draft');
	const [lowFirst, setLowFirst] = useState(true);
	const [selected, setSelected] = useState(0);
	const { counts, refresh } = useClipCounts();
	const { page, more, replace } = useClips(filter, lowFirst);
	const clip = page.clips[selected];

	const choose = (value: ClipFilter, low: boolean): void =>
	{
		setFilter(value);
		setLowFirst(low);
		setSelected(0);
	};
	const move = useCallback((step: 1 | -1) =>
	{
		const last = Math.max(page.clips.length - 1, 0);
		setSelected((index) => Math.min(Math.max(index + step, 0), last));
	}, [page.clips.length]);
	const saved = (detail: ClipDetail): void =>
	{
		replace(detail);
		refresh();
	};

	return (
		<div className="review-page">
			<PageHeader step={4} title={t('전사 · 검수', 'Transcribe · review')} aside={<ReviewProgress counts={counts} />}>
				{t(
					<>AI 가 초안을 쓰고, 나는 고치기만 해요. <LowWord>주황 밑줄</LowWord>은 AI 가 자신 없는 낱말이에요.</>,
					<>The AI writes a draft; you only fix it. <LowWord>Orange
						underlines</LowWord> mark words the AI is unsure of.</>,
				)}
			</PageHeader>
			<div className="review-page__body">
				<ClipList
					clips={page.clips}
					total={page.total}
					selected={selected}
					onSelect={setSelected}
					onMore={more}
					filter={filter}
					lowFirst={lowFirst}
					counts={counts}
					onChange={choose}
				/>
				{clip
					? <ClipEditor key={clip.id} clipId={clip.id} onSaved={saved} onMove={move} />
					: <Card label={t('편집기', 'Editor')}><p className="muted">{t('고를 클립이 없어요.', 'No clip to pick.')}</p></Card>}
				<aside className="review-page__side" aria-label={t('규칙서와 기술 노트', 'Rulebook and tech notes')}>
					<RulebookCard />
					<ReviewNotes />
				</aside>
			</div>
		</div>
	);
}
