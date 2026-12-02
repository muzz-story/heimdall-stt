import './ClipEditor.css';

import { type KeyboardEvent, type ReactElement, useRef, useState } from 'react';

import { locale, t } from '@/shared/i18n';
import { errorText } from '@/shared/api/http';
import { formatClock } from '@/shared/lib/format';
import { Alert, Button, Card, Checkbox, Field, Kbd } from '@/shared/ui';

import { clipAudioUrl, saveTranscript } from '../api/clipApi';
import { useClipDetail } from '../hooks/useClipDetail';
import { useShortcuts } from '../hooks/useShortcuts';
import { confirmedTranscript, toggleFlag } from '../model/review';
import type { ClipDetail, ClipEdit, ClipFlag } from '../model/types';
import { AudioPlayer, togglePlay } from './AudioPlayer';
import { ClipStatusBadge } from './ClipStatusBadge';
import { DraftWords } from './DraftWords';
import { SpeakerField } from './SpeakerField';

const FLAGS: [ClipFlag, string][] = [
	['noise', t('잡음 심함', 'Heavy noise')],
	['overlap', t('화자 겹침', 'Overlapping speakers')],
	['silence', t('말 없음 (빈 정답)', 'No speech (empty label)')],
];

interface EditorProps
{
	onSaved: (clip: ClipDetail) => void;
	onMove: (step: 1 | -1) => void;
}

function EditHistory({ edits }: { edits: ClipEdit[] }): ReactElement | null
{
	if (edits.length === 0)
	{
		return null;
	}
	return (
		<details className="clip-editor__history">
			<summary>{t(`고친 이력 ${edits.length}개`, `${edits.length} edits`)}</summary>
			<ul>
				{edits.map((edit, index) => (
					<li key={index}>
						<span className="mono muted">{new Date(edit.at).toLocaleString(locale)}</span>{' '}
						<del>{edit.before || t('[빈 정답]', '[empty]')}</del> → {edit.after || t('[빈 정답]', '[empty]')}
					</li>
				))}
			</ul>
		</details>
	);
}

function Keys(): ReactElement
{
	return (
		<p className="clip-editor__keys">
			<span><Kbd>Space</Kbd> {t('재생', 'play')}</span>
			<span><Kbd>Enter</Kbd> {t('확정', 'confirm')}</span>
			<span><Kbd>Esc</Kbd> {t('입력칸 나가기', 'leave the text box')}</span>
			<span><Kbd>Ctrl</Kbd> + <Kbd>←</Kbd><Kbd>→</Kbd> {t('이동', 'move')}</span>
		</p>
	);
}

/** 정답을 확정하고 다음 클립으로 넘어가요. 실패하면 오류 글을 돌려줘요. */
function useConfirm(clip: ClipDetail, { onSaved, onMove }: EditorProps): {
	saving: boolean;
	error: string;
	confirm: (text: string, flags: ClipFlag[]) => void;
}
{
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState('');
	const confirm = (text: string, flags: ClipFlag[]): void =>
	{
		if (saving)
		{
			return;
		}
		const update = confirmedTranscript(text, flags);
		setSaving(true);
		setError('');
		saveTranscript(clip.id, update)
			.then(() =>
			{
				onSaved({ ...clip, ...update });
				onMove(1);
			})
			.catch((e: unknown) => setError(errorText(e)))
			.finally(() => setSaving(false));
	};
	return { saving, error, confirm };
}

function ClipForm({ clip, ...props }: EditorProps & { clip: ClipDetail }): ReactElement
{
	const audio = useRef<HTMLAudioElement>(null);
	const [text, setText] = useState(clip.text);
	const [flags, setFlags] = useState(clip.flags);
	const { saving, error, confirm } = useConfirm(clip, props);
	useShortcuts(() => togglePlay(audio.current), props.onMove);

	const changeFlag = (flag: ClipFlag, on: boolean): void =>
	{
		setFlags(toggleFlag(flags, flag, on));
		if (flag === 'silence' && on)
		{
			setText('');
		}
	};
	const onKey = (event: KeyboardEvent<HTMLTextAreaElement>): void =>
	{
		// 한글 조합 중 Enter 는 글자를 끝내는 키라서 확정으로 받지 않아요
		if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing)
		{
			event.preventDefault();
			confirm(text, flags);
		}
		else if (event.key === 'Escape')
		{
			event.currentTarget.blur();
		}
	};

	return (
		<Card
			className="clip-editor"
			label={t('편집기', 'Editor')}
			title={<span className="mono">{clip.id}.wav</span>}
			aside={<ClipStatusBadge status={clip.status} />}
		>
			<p className="muted mono">
				{formatClock(clip.end - clip.start)} · 16kHz
				{clip.env && ` · ${clip.env}`} · {clip.source}
			</p>
			<SpeakerField clip={clip} onSaved={props.onSaved} />
			<AudioPlayer url={clipAudioUrl(clip.id)} audio={audio} />
			<div>
				<h3 className="clip-editor__label">{t('AI 초안 · Whisper large-v3', 'AI draft · Whisper large-v3')}</h3>
				<DraftWords words={clip.words} />
			</div>
			<Field label={t('최종 전사 (여기를 고치면 돼요)', 'Final transcript (edit here)')}>
				<textarea
					className="clip-editor__text"
					value={text}
					rows={3}
					onChange={(e) => setText(e.target.value)}
					onKeyDown={onKey}
					disabled={flags.includes('silence')}
				/>
			</Field>
			<fieldset className="clip-editor__flags">
				<legend className="clip-editor__label">{t('품질 표시', 'Quality flags')}</legend>
				{FLAGS.map(([flag, label]) => (
					<Checkbox
						key={flag}
						label={label}
						checked={flags.includes(flag)}
						onChange={(e) => changeFlag(flag, e.target.checked)}
					/>
				))}
			</fieldset>
			{error && <Alert>{error}</Alert>}
			<footer className="clip-editor__footer">
				<Keys />
				<Button onClick={() => props.onMove(1)}>{t('건너뛰기', 'Skip')}</Button>
				<Button variant="primary" onClick={() => confirm(text, flags)} disabled={saving}>
					{t('확정하고 다음', 'Confirm and next')}
				</Button>
			</footer>
			<EditHistory edits={clip.edits} />
		</Card>
	);
}

/** 클립 하나를 듣고 AI 초안을 보며 정답을 고쳐 확정해요. 고친 이력은 API 가 남겨요. */
export function ClipEditor({ clipId, ...props }: EditorProps & { clipId: string }): ReactElement
{
	const { clip, error } = useClipDetail(clipId);
	if (!clip)
	{
		return (
			<Card label={t('편집기', 'Editor')}>
				{error ? <Alert>{error}</Alert> : <p className="muted">{t('불러오는 중…', 'Loading…')}</p>}
			</Card>
		);
	}
	return <ClipForm clip={clip} {...props} />;
}
