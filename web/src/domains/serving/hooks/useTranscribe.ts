import { useState } from 'react';

import { errorText } from '@/shared/api/http';

import { transcribe } from '../api/servingApi';
import type { Transcript } from '../model/types';

export interface Transcription
{
	/** 마지막으로 보낸 파일 이름. */
	file: string;
	result: Transcript | null;
	busy: boolean;
	error: string;
	send: (file: File) => void;
}

/** 음성 파일 하나를 고른 모델로 받아써요. 새로 보내면 전 결과를 지워요. */
export function useTranscribe(model: string, diarize: boolean): Transcription
{
	const [file, setFile] = useState('');
	const [result, setResult] = useState<Transcript | null>(null);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState('');
	const send = (next: File): void =>
	{
		setFile(next.name);
		setResult(null);
		setError('');
		setBusy(true);
		transcribe(next, model, diarize)
			.then(setResult)
			.catch((reason: unknown) => setError(errorText(reason)))
			.finally(() => setBusy(false));
	};
	return { file, result, busy, error, send };
}
