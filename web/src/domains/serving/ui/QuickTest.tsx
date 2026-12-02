import { type DragEvent, type ReactElement, useState } from 'react';

import { t } from '@/shared/i18n';
import { formatClock } from '@/shared/lib/format';
import { Alert, Button, Card, Field } from '@/shared/ui';

import { useRecorder } from '../hooks/useRecorder';
import type { Server } from '../hooks/useServer';
import { useTranscribe } from '../hooks/useTranscribe';
import { pickModel, speakerNames, toSrt, toTxt } from '../model/transcript';
import type { ServeModel, Transcript } from '../model/types';

function download(name: string, text: string, type: string): void
{
	const url = URL.createObjectURL(new Blob([text], { type }));
	const link = document.createElement('a');
	link.href = url;
	link.download = name;
	link.click();
	URL.revokeObjectURL(url);
}

function Downloads({ result, stem }: { result: Transcript; stem: string }): ReactElement
{
	const { segments } = result;
	return (
		<div className="test-page__downloads">
			<Button size="sm" onClick={() => download(`${stem}.txt`, toTxt(segments), 'text/plain')}>TXT</Button>
			<Button size="sm" onClick={() => download(`${stem}.srt`, toSrt(segments), 'application/x-subrip')}>
				{t('SRT 자막', 'SRT subtitles')}
			</Button>
			<Button size="sm" onClick={() => download(`${stem}.json`, JSON.stringify(result, null, 2), 'application/json')}>
				JSON
			</Button>
		</div>
	);
}

function Result({ result, file }: { result: Transcript; file: string }): ReactElement
{
	const names = speakerNames(result.segments);
	return (
		<>
			<ul className="test-page__facts" aria-label={t('받아쓰기 정보', 'Transcription details')}>
				<li className="mono">{file} · {formatClock(result.duration)}</li>
				<li className="mono">{result.model}</li>
				<li>{t('처리 시간', 'Processing time')} <span className="mono">{result.seconds.toFixed(1)}{t('초', ' s')}</span></li>
				{result.hotwords.length > 0 && <li>{t(`용어 ${result.hotwords.length}개 적용`, `${result.hotwords.length} terms applied`)}</li>}
			</ul>
			<ol className="test-page__segments" aria-label={t('받아쓴 구간', 'Transcribed segments')}>
				{result.segments.map((segment) => (
					<li key={`${segment.start}-${segment.text}`} className="test-page__segment">
						<span className="mono muted">{formatClock(segment.start)}</span>
						<span className="test-page__speaker">{segment.speaker === null ? '—' : names.get(segment.speaker)}</span>
						<span>{segment.text}</span>
					</li>
				))}
			</ol>
			{result.segments.length === 0 && <p className="muted">{t('말소리를 찾지 못했어요.', 'No speech found.')}</p>}
			<Downloads result={result} stem={file.replace(/\.[^.]+$/, '')} />
		</>
	);
}

interface ModelPickerProps
{
	models: ServeModel[];
	model: string;
	onPick: (name: string) => void;
}

function ModelPicker({ models, model, onPick }: ModelPickerProps): ReactElement | null
{
	if (models.length < 2)
	{
		return null;
	}
	return (
		<Field label={t('모델', 'Model')} inline>
			<select value={model} onChange={(event) => onPick(event.target.value)}>
				{models.map(({ name }) => <option key={name} value={name}>{name}</option>)}
			</select>
		</Field>
	);
}

/** 파일 끌어다 놓기 · 고르기 · 마이크 녹음 칸이에요. */
interface DropZoneProps
{
	enabled: boolean;
	onFile: (file: File) => void;
}

function DropZone({ enabled, onFile }: DropZoneProps): ReactElement
{
	const pick = (files: FileList | null): void =>
	{
		if (files?.[0])
		{
			onFile(files[0]);
		}
	};
	const recorder = useRecorder(onFile);
	const drop = (event: DragEvent): void =>
	{
		event.preventDefault();
		const dropped = event.dataTransfer.files[0];
		if (dropped && enabled)
		{
			onFile(dropped);
		}
	};
	return (
		<>
			<div className="test-page__drop" onDragOver={(event) => event.preventDefault()} onDrop={drop}>
				<span className="muted">{t('음성 파일을 여기에 끌어다 놓거나', 'Drop an audio file here, or')}</span>
				<label className={`test-page__pick${enabled ? '' : ' test-page__pick--off'}`}>
					{t('파일 선택', 'Choose file')}
					<input
						type="file"
						accept="audio/*,video/*"
						className="sr-only"
						disabled={!enabled}
						onChange={(event) => pick(event.target.files)}
					/>
				</label>
				{recorder.recording
					? <Button variant="danger" onClick={recorder.stop}>{t('녹음 멈추고 받아쓰기', 'Stop and transcribe')}</Button>
					: <Button onClick={recorder.start} disabled={!enabled}>{t('마이크 녹음', 'Record microphone')}</Button>}
			</div>
			{recorder.error && <Alert>{recorder.error}</Alert>}
		</>
	);
}

/** 바로 테스트: 파일 · 마이크 녹음을 띄운 서버로 받아써요. */
export function QuickTest({ server, diarize }: { server: Server; diarize: boolean }): ReactElement
{
	const { models, state, diarize: loaded } = server.status ?? { models: [], state: 'stopped', diarize: null };
	const [picked, setPicked] = useState('');
	const model = pickModel(models, picked);
	// 화자 분리 없이 뜬 서버는 diarize 를 거절해서, 그럴 땐 받아쓰기만 해요
	const job = useTranscribe(model, diarize && loaded !== false);
	const ready = state === 'running';
	return (
		<Card title={t('바로 테스트', 'Quick test')}>
			{!ready && <Alert tone="info">{t('API 서버를 시작하면 받아써 볼 수 있어요.', 'Start the API server to try transcribing.')}</Alert>}
			<ModelPicker models={models} model={model} onPick={setPicked} />
			<DropZone enabled={ready && !job.busy} onFile={job.send} />
			{job.busy && <p className="muted">{t(`${job.file} 받아쓰는 중…`, `Transcribing ${job.file}…`)}</p>}
			{job.error && <Alert>{job.error}</Alert>}
			{job.result && <Result result={job.result} file={job.file} />}
		</Card>
	);
}
