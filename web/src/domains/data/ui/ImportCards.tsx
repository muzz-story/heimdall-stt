import { type FormEvent, type ReactElement, useState } from 'react';

import { t } from '@/shared/i18n';
import { errorText } from '@/shared/api/http';
import { Alert, Badge, Button, Card, Checkbox, Field } from '@/shared/ui';

import { fetchHubPlan, importFolder, importHub, uploadFiles } from '../api/importApi';
import type { Imports } from '../hooks/useImport';
import { type HubPlan, planLines, type SourceRow, sourcesOf } from '../model/sources';

/** 녹음 파일로 고를 수 있는 형식이에요 (heimdall-data 가 읽는 것과 같아요). */
const ACCEPT = '.wav,.mp3,.m4a,.aac,.flac,.ogg,.opus,.webm,.mp4,.wma';

interface PickerProps
{
	sources: readonly SourceRow[];
	value: string;
	onChange: (id: string) => void;
}

/** 출처 고르기예요. 없으면 아래 출처 장부에서 먼저 더하라고 해요. */
function SourcePicker({ sources, value, onChange }: PickerProps): ReactElement
{
	return (
		<Field label={t('출처', 'Source')} hint={sources.length ? undefined : t('아래 출처 장부에서 출처를 먼저 더해요', 'Add a source in the ledger below first')}>
			<select
				value={value}
				onChange={(event) => onChange(event.target.value)}
				disabled={!sources.length}
			>
				<option value="">{t('고르기', 'Choose')}</option>
				{sources.map((source) => (
					<option key={source.id} value={source.id}>
						{source.id} · {source.license}
					</option>
				))}
			</select>
		</Field>
	);
}

interface EnvProps
{
	value: string;
	onChange: (env: string) => void;
}

function EnvField({ value, onChange }: EnvProps): ReactElement
{
	return (
		<Field
			label={t('녹음 환경', 'Recording setting')}
			hint={t('예: meeting · phone · lecture. 평가 화면에서 환경별 점수로 나눠요', 'e.g. meeting · phone · lecture. The evaluation screen scores each setting')}
		>
			<input value={value} onChange={(event) => onChange(event.target.value)} />
		</Field>
	);
}

/** 내 녹음 파일을 올려 가져와요. 직접 녹음은 녹음된 사람 모두의 동의가 있어야 해요. */
export function RecordingCard({ imports }: { imports: Imports }): ReactElement
{
	const own = sourcesOf(imports.data ?? [], true);
	const [files, setFiles] = useState<File[]>([]);
	const [source, setSource] = useState('');
	const [speaker, setSpeaker] = useState('');
	const [env, setEnv] = useState('');
	const [consent, setConsent] = useState(false);
	const [busy, setBusy] = useState(false);
	const submit = (event: FormEvent): void =>
	{
		event.preventDefault();
		setBusy(true);
		void imports.run(async () =>
		{
			const { folder } = await uploadFiles(files);
			return importFolder({ folder, source, speaker, env, consent });
		}).then((ok) => ok && setFiles([])).finally(() => setBusy(false));
	};
	return (
		<Card title={t('내 녹음 파일', 'My recordings')} aside={<Badge tone="primary">{t('평가셋에 들어가요', 'Goes into the eval set')}</Badge>}>
			<p className="muted">
				{t(
					'wav · mp3 · m4a · mp4 등을 골라 올려요. 16kHz 로 바꾸고 30초 이하 클립으로 잘라요.',
					'Pick wav, mp3, m4a, mp4 and similar files to upload. They become 16 kHz and are cut into clips of 30 s or less.',
				)}
			</p>
			<form className="import-page__form" onSubmit={submit}>
				<Field
					label={t('녹음 파일', 'Recording files')}
					hint={files.length ? t(`${files.length}개 골랐어요`, `${files.length} chosen`) : undefined}
				>
					<input type="file" multiple accept={ACCEPT} onChange={(event) => setFiles([...event.target.files ?? []])} />
				</Field>
				<SourcePicker sources={own} value={source} onChange={setSource} />
				<Field
					label={t('화자', 'Speaker')}
					hint={t('화자 단위로 평가셋을 나눠요. 비우면 녹음마다 다른 화자로 봐요', 'The eval set is split by speaker. Empty means each recording is its own speaker')}
				>
					<input value={speaker} onChange={(event) => setSpeaker(event.target.value)} />
				</Field>
				<EnvField value={env} onChange={setEnv} />
				<Checkbox
					label={t('녹음된 사람 모두가 연구용 사용에 동의했어요', 'Everyone recorded agreed to research use')}
					checked={consent}
					onChange={(event) => setConsent(event.target.checked)}
				/>
				<Button variant="primary" type="submit" disabled={busy || !files.length || !source || !consent}>
					{busy ? t('올리는 중…', 'Uploading…') : t('올리고 가져오기', 'Upload and import')}
				</Button>
			</form>
		</Card>
	);
}

/** WSL 의 폴더를 통째로 가져와요 (AI Hub 처럼 큰 데이터). 올리지 않고 그 자리에서 읽어요. */
export function FolderCard({ imports }: { imports: Imports }): ReactElement
{
	const others = sourcesOf(imports.data ?? [], false);
	const [folder, setFolder] = useState('');
	const [source, setSource] = useState('');
	const [env, setEnv] = useState('');
	const submit = (event: FormEvent): void =>
	{
		event.preventDefault();
		void imports.run(() => importFolder({ folder: folder.trim(), source, speaker: '', env, consent: false }));
	};
	return (
		<Card title={t('AI Hub · 내려받은 폴더', 'AI Hub · downloaded folder')}>
			<p className="muted">
				{t(
					'내려받은 폴더를 WSL 경로로 지정해요. 데이터셋마다 약관이 달라서 출처 장부에 꼭 적어요.',
					'Point to the downloaded folder by its WSL path. Terms differ per dataset, so record them in the source ledger.',
				)}
			</p>
			<form className="import-page__form" onSubmit={submit}>
				<Field
					label={t('WSL 폴더 경로', 'WSL folder path')}
					hint={t('예: /home/나/aihub/회의음성. 하위 폴더까지 찾아요', 'e.g. /home/me/aihub/meetings. Subfolders are searched too')}
				>
					<input
						value={folder}
						spellCheck={false}
						onChange={(event) => setFolder(event.target.value)}
					/>
				</Field>
				<SourcePicker sources={others} value={source} onChange={setSource} />
				<EnvField value={env} onChange={setEnv} />
				<Button variant="primary" type="submit" disabled={!folder.trim() || !source}>{t('폴더 가져오기', 'Import folder')}</Button>
			</form>
		</Card>
	);
}

/** "용량 보기" 결과예요. 디스크가 모자라면 경고해요 (가져오기도 서버가 막아요). */
function PlanNote({ plan, error }: { plan: HubPlan | null; error: string }): ReactElement | null
{
	if (error)
	{
		return <Alert>{error}</Alert>;
	}
	if (!plan)
	{
		return null;
	}
	const { lines, enough } = planLines(plan);
	return (
		<div className="import-page__plan">
			{lines.map((line) => <p key={line} className="muted">{line}</p>)}
			{!enough && (
				<Alert>
					{t(
						'디스크가 모자라요 (가져온 뒤 남겨 둘 여유 포함). "가져올 파일 수" 를 줄여요.',
						'Not enough disk (including the margin kept after import). Lower "Files to import".',
					)}
				</Alert>
			)}
		</div>
	);
}

/** 허깅페이스 공개 데이터셋을 정답째 가져와요. 받기 전에 크기 · 디스크를 보고, 앞에서 N 개 파일만 가져올 수 있어요. */
export function HubCard({ imports }: { imports: Imports }): ReactElement
{
	const others = sourcesOf(imports.data ?? [], false);
	const [repo, setRepo] = useState('');
	const [split, setSplit] = useState('train');
	const [source, setSource] = useState('');
	const [env, setEnv] = useState('');
	const [textColumn, setTextColumn] = useState('');
	const [speakerColumn, setSpeakerColumn] = useState('');
	const [maxFiles, setMaxFiles] = useState('');
	const [plan, setPlan] = useState<HubPlan | null>(null);
	const [planError, setPlanError] = useState('');
	const count = Math.max(0, Math.floor(Number(maxFiles) || 0));
	const ready = repo.includes('/') && Boolean(split.trim());
	const showPlan = (): void =>
	{
		setPlanError('');
		fetchHubPlan(repo.trim(), split.trim(), count)
			.then(setPlan)
			.catch((reason: unknown) =>
			{
				setPlan(null);
				setPlanError(errorText(reason));
			});
	};
	const submit = (event: FormEvent): void =>
	{
		event.preventDefault();
		const request = {
			repo: repo.trim(),
			split: split.trim(),
			source,
			env,
			text_column: textColumn.trim(),
			speaker_column: speakerColumn.trim(),
			max_files: count,
		};
		void imports.run(() => importHub(request));
	};
	return (
		<Card title={t('공개 데이터셋', 'Public dataset')}>
			<p className="muted">
				{t(
					'허깅페이스 저장소의 parquet 를 정답째(확정) 가져와요. 사람이 만든 정답만 넣어요. 라이선스는 저장소 카드를 보고 장부에 적어요. 열 이름이 맞지 않으면 받기 전에 있는 열을 알려줘요.',
					'Imports parquet files from a Hugging Face repository with their labels (confirmed). Use human-made labels only. Read the license on the repository card and record it in the ledger. If column names don\'t match, the columns found are listed before downloading.',
				)}
			</p>
			<form className="import-page__form" onSubmit={submit}>
				<Field label={t('저장소', 'Repository')} hint={t('예: kresnik/zeroth_korean', 'e.g. kresnik/zeroth_korean')}>
					<input
						value={repo}
						spellCheck={false}
						onChange={(event) => setRepo(event.target.value)}
					/>
				</Field>
				<Field label="split">
					<input
						value={split}
						spellCheck={false}
						onChange={(event) => setSplit(event.target.value)}
					/>
				</Field>
				<Field
					label={t('가져올 파일 수', 'Files to import')}
					hint={t('비우면 전부. 테스트는 1~2개면 충분해요. 늘려서 다시 하면 이어서 가져와요', 'Empty means all. 1–2 is enough to test. Raise it and run again to continue')}
				>
					<input
						type="number"
						min={0}
						value={maxFiles}
						placeholder={t('전부', 'All')}
						onChange={(event) => setMaxFiles(event.target.value)}
					/>
				</Field>
				<Field
					label={t('정답 열', 'Text column')}
					hint={t('비우면 text · sentence · transcription · transcripts 순서로 찾아요', 'Empty tries text, sentence, transcription, transcripts in that order')}
				>
					<input
						value={textColumn}
						spellCheck={false}
						placeholder={t('자동', 'Auto')}
						onChange={(event) => setTextColumn(event.target.value)}
					/>
				</Field>
				<Field
					label={t('화자 열', 'Speaker column')}
					hint={t('비우면 speaker_id · client_id 를 찾고, 없으면 파일마다 화자 하나로 봐요', 'Empty tries speaker_id, client_id; otherwise each file is one speaker')}
				>
					<input
						value={speakerColumn}
						spellCheck={false}
						placeholder={t('자동', 'Auto')}
						onChange={(event) => setSpeakerColumn(event.target.value)}
					/>
				</Field>
				<SourcePicker sources={others} value={source} onChange={setSource} />
				<EnvField value={env} onChange={setEnv} />
				<PlanNote plan={plan} error={planError} />
				<Button type="button" disabled={!ready} onClick={showPlan}>{t('용량 보기', 'Size')}</Button>
				<Button variant="primary" type="submit" disabled={!ready || !source}>
					{t('저장소 가져오기', 'Import repository')}
				</Button>
			</form>
		</Card>
	);
}

/** TTS 합성 음성은 아직 만드는 작업이 없어요. */
export function TtsCard(): ReactElement
{
	return (
		<Card title={t('TTS 합성 음성', 'TTS synthetic speech')} aside={<Badge tone="neutral">{t('준비 중', 'Coming soon')}</Badge>}>
			<p className="muted">
				{t(
					'부족한 문장(숫자 · 용어)을 만들어 채워요. 학습 전용이고 평가셋에는 넣지 않아요. 합성 작업은 아직 없어서, 지금은 합성한 wav 폴더를 위의 폴더 가져오기로 tts 출처로 넣어요.',
					'Fills gaps (numbers, terms) with generated sentences. Training only, never in the eval set. There is no synthesis job yet, so import a folder of synthesized wav files above with a tts source.',
				)}
			</p>
		</Card>
	);
}
