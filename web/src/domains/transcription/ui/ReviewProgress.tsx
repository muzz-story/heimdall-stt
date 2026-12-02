import './ReviewProgress.css';

import type { ReactElement } from 'react';

import { t } from '@/shared/i18n';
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
				<strong>{t('검수 진행', 'Review progress')}</strong>
				<span className="mono">{done.toLocaleString()} / {total.toLocaleString()} {t('클립', 'clips')}</span>
			</p>
			<ProgressBar value={done} max={total} label={t('검수한 클립', 'Reviewed clips')} tone="success" />
			<p className="muted">
				{t('AI 초안', 'AI draft')} {draft.toLocaleString()} · {t('정답 없음', 'no label')} {empty.toLocaleString()}
			</p>
		</div>
	);
}
