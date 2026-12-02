import './ClipList.css';

import type { ReactElement } from 'react';

import { t } from '@/shared/i18n';
import { formatClock, formatPercent } from '@/shared/lib/format';
import { Button, Checkbox, ChipGroup, ToggleChip } from '@/shared/ui';

import type { Clip, ClipCounts, ClipFilter } from '../model/types';
import { ClipStatusBadge } from './ClipStatusBadge';

const FILTERS: [ClipFilter, string][] = [
	['draft', t('AI 초안', 'AI draft')],
	['confirmed', t('확정', 'Confirmed')],
	['new', t('정답 없음', 'No label')],
	['all', t('전체', 'All')],
];

function filterCount(counts: ClipCounts, filter: ClipFilter): number
{
	return filter === 'all'
		? Object.values(counts).reduce<number>((sum, n) => sum + (n ?? 0), 0)
		: counts[filter] ?? 0;
}

interface ClipFiltersProps
{
	filter: ClipFilter;
	lowFirst: boolean;
	counts: ClipCounts;
	onChange: (filter: ClipFilter, lowFirst: boolean) => void;
}

function ClipFilters({ filter, lowFirst, counts, onChange }: ClipFiltersProps): ReactElement
{
	return (
		<div className="clip-list__filters">
			<ChipGroup label={t('클립 상태', 'Clip status')}>
				{FILTERS.map(([value, label]) => (
					<ToggleChip
						key={value}
						pressed={filter === value}
						onClick={() => onChange(value, lowFirst)}
					>
						{label} <span className="mono">{filterCount(counts, value).toLocaleString()}</span>
					</ToggleChip>
				))}
			</ChipGroup>
			<Checkbox
				label={t('자신 없는 클립부터', 'Least confident first')}
				checked={lowFirst}
				onChange={(e) => onChange(filter, e.target.checked)}
			/>
		</div>
	);
}

interface ClipListProps extends ClipFiltersProps
{
	clips: Clip[];
	total: number;
	selected: number;
	onSelect: (index: number) => void;
	onMore: () => void;
}

/** 필터 + 클립 목록이에요. 고른 클립은 파란 테두리로 보여줘요. */
export function ClipList({
	clips,
	total,
	selected,
	onSelect,
	onMore,
	...filters
}: ClipListProps): ReactElement
{
	return (
		<section className="clip-list" aria-label={t('클립 목록', 'Clip list')}>
			<ClipFilters {...filters} />
			<ul className="clip-list__items">
				{clips.map((clip, index) => (
					<li key={clip.id}>
						<button
							type="button"
							className={`clip-list__row${index === selected ? ' clip-list__row--on' : ''}`}
							aria-current={index === selected}
							onClick={() => onSelect(index)}
						>
							<span className="clip-list__id mono">{clip.id}</span>
							<span className="clip-list__meta mono">
								{formatClock(clip.end - clip.start)}
								{clip.confidence !== null && ` · ${formatPercent(clip.confidence)}`}
							</span>
							<ClipStatusBadge status={clip.status} />
						</button>
					</li>
				))}
			</ul>
			{clips.length === 0 && <p className="muted clip-list__empty">{t('이 조건의 클립이 없어요.', 'No clips match.')}</p>}
			{clips.length < total && (
				<Button size="sm" onClick={onMore}>{t('더 불러오기', 'Load more')} ({clips.length} / {total.toLocaleString()})</Button>
			)}
		</section>
	);
}
