import './ReviewProgress.css';

import type { ReactElement } from 'react';

import { ProgressBar } from '@/shared/ui';

import { reviewProgress } from '../model/review';
import type { ClipCounts } from '../model/types';

/** 화면 머리 오른쪽의 검수 진행 요약이에요: 확정한 클립 / 전체. */
export function ReviewProgress({ counts }: { counts: ClipCounts }): ReactElement
{
	const { done, total, draft, empty } = reviewProgress(counts);
	return (
		<div className="review-progress">
			<p className="review-progress__head">
				<strong>검수 진행</strong>
				<span className="mono">{done.toLocaleString()} / {total.toLocaleString()} 클립</span>
			</p>
			<ProgressBar value={done} max={total} label="검수한 클립" tone="success" />
			<p className="muted">AI 초안 {draft.toLocaleString()} · 정답 없음 {empty.toLocaleString()}</p>
		</div>
	);
}
