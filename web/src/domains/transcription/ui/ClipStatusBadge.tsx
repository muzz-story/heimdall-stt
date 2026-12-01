import type { ReactElement } from 'react';

import { Badge, type Tone } from '@/shared/ui';

import type { ClipStatus } from '../model/types';

const LABELS: Record<ClipStatus, [string, Tone]> = {
	new: ['정답 없음', 'neutral'],
	draft: ['AI 초안', 'neutral'],
	confirmed: ['확정', 'success'],
	reviewed: ['2차 검수', 'success'],
};

/** 클립 상태의 한국어 이름이에요. */
export function clipStatusLabel(status: ClipStatus): string
{
	return LABELS[status][0];
}

/** 클립 상태를 정해진 글자와 색으로 보여줘요. */
export function ClipStatusBadge({ status }: { status: ClipStatus }): ReactElement
{
	const [label, tone] = LABELS[status];
	return <Badge tone={tone}>{label}</Badge>;
}
