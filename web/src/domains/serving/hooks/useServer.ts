import { useCallback, useEffect, useState } from 'react';

import { errorText } from '@/shared/api/http';

import { fetchServer, startServer, stopServer } from '../api/servingApi';
import type { ServerStatus } from '../model/types';

/** 뜨는 중에는 자주, 그 밖에는 가끔 상태를 다시 읽어요 (직접 띄운 서버도 알아채게). */
const POLL_MS = { starting: 1500, idle: 5000 };

export interface Server
{
	status: ServerStatus | null;
	error: string;
	busy: boolean;
	start: (diarize: boolean) => void;
	stop: () => void;
}

/** 서빙 상태를 따라가며 띄우기 · 끄기를 해요. */
export function useServer(): Server
{
	const [status, setStatus] = useState<ServerStatus | null>(null);
	const [error, setError] = useState('');
	const [busy, setBusy] = useState(false);
	const state = status?.state;
	useEffect(() =>
	{
		let alive = true;
		const refresh = (): void =>
		{
			fetchServer()
				.then((next) => alive && setStatus(next))
				.catch((reason: unknown) => alive && setError(errorText(reason)));
		};
		refresh();
		const timer = window.setInterval(refresh, state === 'starting' ? POLL_MS.starting : POLL_MS.idle);
		return () =>
		{
			alive = false;
			window.clearInterval(timer);
		};
	}, [state]);
	const run = useCallback((action: () => Promise<ServerStatus>): void =>
	{
		setBusy(true);
		setError('');
		action()
			.then(setStatus)
			.catch((reason: unknown) => setError(errorText(reason)))
			.finally(() => setBusy(false));
	}, []);
	return {
		status,
		error,
		busy,
		start: (diarize) => run(() => startServer(diarize)),
		stop: () => run(stopServer),
	};
}
