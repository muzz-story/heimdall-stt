import { useRef, useState } from 'react';

import { t } from '@/shared/i18n';
import { errorText } from '@/shared/api/http';

export interface Recorder
{
	recording: boolean;
	error: string;
	start: () => void;
	/** 녹음을 멈추고, 녹음한 파일을 onDone 으로 넘겨요. */
	stop: () => void;
}

/** 마이크로 녹음해요. 브라우저가 만든 webm(opus) 을 서빙이 그대로 읽어요. */
export function useRecorder(onDone: (file: File) => void): Recorder
{
	const recorder = useRef<MediaRecorder | null>(null);
	const [recording, setRecording] = useState(false);
	const [error, setError] = useState('');
	const start = (): void =>
	{
		setError('');
		navigator.mediaDevices.getUserMedia({ audio: true })
			.then((stream) =>
			{
				const chunks: Blob[] = [];
				const next = new MediaRecorder(stream);
				next.ondataavailable = (event): void => void chunks.push(event.data);
				next.onstop = (): void =>
				{
					stream.getTracks().forEach((track) => track.stop());
					const type = next.mimeType || 'audio/webm';
					onDone(new File(chunks, `mic-${Date.now()}.webm`, { type }));
				};
				next.start();
				recorder.current = next;
				setRecording(true);
			})
			.catch((reason: unknown) => setError(t(`마이크를 쓸 수 없어요: ${errorText(reason)}`, `Can't use the microphone: ${errorText(reason)}`)));
	};
	const stop = (): void =>
	{
		recorder.current?.stop();
		recorder.current = null;
		setRecording(false);
	};
	return { recording, error, start, stop };
}
