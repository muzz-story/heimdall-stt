import { useEffect } from 'react';

function isTyping(target: EventTarget | null): boolean
{
	return target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement;
}

/** 검수 단축키: Ctrl+←/→ 이동, 입력칸 · 버튼 밖에서 Space 재생. */
export function useShortcuts(toggle: () => void, onMove: (step: 1 | -1) => void): void
{
	useEffect(() =>
	{
		const handle = (event: KeyboardEvent): void =>
		{
			if (event.ctrlKey && (event.key === 'ArrowRight' || event.key === 'ArrowLeft'))
			{
				event.preventDefault();
				onMove(event.key === 'ArrowRight' ? 1 : -1);
			}
			// 버튼 위의 Space 는 버튼을 누르는 키라서 재생으로 받지 않아요
			else if (event.key === ' ' && !isTyping(event.target) && !(event.target instanceof HTMLButtonElement))
			{
				event.preventDefault();
				toggle();
			}
		};
		window.addEventListener('keydown', handle);
		return () => window.removeEventListener('keydown', handle);
	}, [toggle, onMove]);
}
