import './SpeakerField.css';

import { type FormEvent, type ReactElement, useEffect, useState } from 'react';

import { errorText } from '@/shared/api/http';
import { Button, Field } from '@/shared/ui';

import { fetchSpeakers, saveSpeaker } from '../api/clipApi';
import type { ClipDetail } from '../model/types';

/** 클립 화자를 바꿔요. 이미 쓰인 화자를 고르거나 새 id 를 적어요. */
export function SpeakerField({ clip, onSaved }: {
	clip: ClipDetail;
	onSaved: (clip: ClipDetail) => void;
}): ReactElement
{
	const [speakers, setSpeakers] = useState<string[]>([]);
	const [saved, setSaved] = useState(clip.speaker ?? '');
	const [speaker, setSpeaker] = useState(saved);
	const [note, setNote] = useState('');
	useEffect(() =>
	{
		fetchSpeakers().then(setSpeakers).catch(() => setSpeakers([]));
	}, []);
	const submit = (event: FormEvent): void =>
	{
		event.preventDefault();
		const next = speaker.trim();
		saveSpeaker(clip.id, next)
			.then(() =>
			{
				setSaved(next);
				setNote('바꿨어요. 다음에 만드는 평가셋 · 데이터셋부터 적용돼요.');
				onSaved({ ...clip, speaker: next });
			})
			.catch((e: unknown) => setNote(errorText(e)));
	};
	return (
		<form className="speaker-field" onSubmit={submit}>
			<Field label="화자" inline>
				<input
					list="speaker-ids"
					value={speaker}
					onChange={(e) => setSpeaker(e.target.value)}
					className="mono"
				/>
			</Field>
			<datalist id="speaker-ids">
				{speakers.map((id) => <option key={id} value={id} />)}
			</datalist>
			<Button size="sm" type="submit" disabled={!speaker.trim() || speaker.trim() === saved}>
				화자 바꾸기
			</Button>
			{note && <span className="speaker-field__note muted">{note}</span>}
		</form>
	);
}
