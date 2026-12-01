import { type KeyboardEvent, type PointerEvent, useRef, useState } from 'react';

const KEY = 'heimdall.assistantWidth';

/** 도우미 패널 너비 범위 · 기본값(px)이에요. 넓은 화면에서만 끌어서 바꿔요. */
export const MIN_WIDTH = 300;
export const MAX_WIDTH = 720;
export const DEFAULT_WIDTH = 340;

/** 화살표 키 한 번에 바뀌는 너비예요. */
const STEP = 16;

/**
 * 너비를 범위 안으로 맞춰요. 작업 영역이 남도록 화면 너비의 절반을 넘지 않아요.
 * @param width 바라는 너비.
 * @param viewport 지금 창 너비.
 */
export function clampWidth(width: number, viewport: number): number
{
	const max = Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, Math.floor(viewport / 2)));
	return Math.round(Math.min(max, Math.max(MIN_WIDTH, width)));
}

function savedWidth(): number
{
	const value = Number(window.localStorage.getItem(KEY));
	return value > 0 ? clampWidth(value, window.innerWidth) : DEFAULT_WIDTH;
}

export interface PanelWidth
{
	width: number;
	/** 패널 왼쪽 가장자리의 손잡이에 그대로 펼쳐요. */
	handle: {
		onPointerDown: (event: PointerEvent<HTMLDivElement>) => void;
		onPointerMove: (event: PointerEvent<HTMLDivElement>) => void;
		onPointerUp: (event: PointerEvent<HTMLDivElement>) => void;
		onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => void;
		onDoubleClick: () => void;
	};
}

/** 도우미 패널 너비예요: 손잡이를 끌거나 ← → 키로 바꾸고, 두 번 누르면 기본값. 이 브라우저에 기억해요. */
export function usePanelWidth(): PanelWidth
{
	const [width, setWidth] = useState(savedWidth);
	const drag = useRef<{ x: number; width: number } | null>(null);
	const apply = (next: number): void =>
	{
		const value = clampWidth(next, window.innerWidth);
		setWidth(value);
		window.localStorage.setItem(KEY, String(value));
	};
	const handle: PanelWidth['handle'] = {
		onPointerDown: (event) =>
		{
			// 끄는 동안 글자가 선택되지 않게 하고, 손잡이 밖으로 나가도 계속 받아요
			event.preventDefault();
			event.currentTarget.setPointerCapture(event.pointerId);
			drag.current = { x: event.clientX, width };
		},
		onPointerMove: (event) =>
		{
			if (drag.current)
			{
				// 패널이 오른쪽에 있어서 왼쪽으로 끌수록 넓어져요
				apply(drag.current.width + drag.current.x - event.clientX);
			}
		},
		onPointerUp: (event) =>
		{
			drag.current = null;
			event.currentTarget.releasePointerCapture(event.pointerId);
		},
		onKeyDown: (event) =>
		{
			const delta = { ArrowLeft: STEP, ArrowRight: -STEP }[event.key];
			if (delta !== undefined)
			{
				event.preventDefault();
				apply(width + delta);
			}
		},
		onDoubleClick: () => apply(DEFAULT_WIDTH),
	};
	return { width, handle };
}
