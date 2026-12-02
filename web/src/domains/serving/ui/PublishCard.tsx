import { type ReactElement, useState } from 'react';

import { t } from '@/shared/i18n';
import { formatBytes } from '@/shared/lib/format';
import { Alert, Badge, Button, Card, ChipGroup, CodeBlock, Field, type Tone, ToggleChip } from '@/shared/ui';

import { releaseUrl } from '../api/publishApi';
import { type Publish, usePublish } from '../hooks/usePublish';
import { modelLabel, type ReleaseJob, releaseJobs, type ReleasePreview, type ReleaseStatus } from '../model/publish';

const STATUS: Record<ReleaseStatus, [string, Tone]> = {
	queued: [t('대기', 'Queued'), 'neutral'],
	running: [t('진행 중', 'Running'), 'primary'],
	done: [t('완료', 'Done'), 'success'],
	failed: [t('실패', 'Failed'), 'warning'],
	canceled: [t('중지됨', 'Stopped'), 'neutral'],
};

const INCLUDES = [
	t('모델 카드 자동 작성 (학습 레시피 · 평가 결과 포함)', 'Model card written automatically (training recipe and evaluation included)'),
	t('데이터 출처 장부 첨부 · 학습 데이터(음성 · 정답)는 넣지 않아요', 'Source ledger attached · no training data (audio or labels)'),
	t('라이선스 표기 (Whisper MIT · 화자 분리 엔진 출처)', 'License notices (Whisper MIT · diarization engine credit)'),
	t('GPU 라이브러리(cuDNN · cuBLAS)는 넣지 않고 설치 안내만 (NVIDIA 약관)', 'GPU libraries (cuDNN, cuBLAS) not included, only install notes (NVIDIA terms)'),
];

type Tab = 'card' | 'notice' | 'files';

const TABS: [Tab, string][] = [['card', 'README.md'], ['notice', 'NOTICE'], ['files', t('파일', 'Files')]];

function previewText(preview: ReleasePreview | null, tab: Tab): string
{
	if (!preview)
	{
		return t('불러오는 중…', 'Loading…');
	}
	if (tab === 'files')
	{
		return preview.files.map(({ name, bytes }) => `${name}  ${formatBytes(bytes)}`).join('\n');
	}
	return preview[tab];
}

function ReleaseRow({ job }: { job: ReleaseJob }): ReactElement
{
	const [label, tone] = STATUS[job.status];
	return (
		<li className="test-page__release">
			<span className="mono">#{job.id} {job.result?.name ?? ''}</span>
			<Badge tone={tone}>{label}</Badge>
			{job.status === 'done' && (
				<>
					<span className="muted mono">{formatBytes(job.result?.bytes ?? 0)}</span>
					<a href={releaseUrl(job.id)} download>{t('내려받기', 'Download')}</a>
				</>
			)}
			{job.error && <span className="test-page__error">{job.error}</span>}
		</li>
	);
}

function ModelPicker({ publish }: { publish: Publish }): ReactElement
{
	if (publish.models.length === 0)
	{
		return <p className="muted">{t('묶을 모델이 아직 없어요. 학습한 모델을 9단계에서 변환해요.', 'No model to bundle yet. Convert a trained model in step 9.')}</p>;
	}
	return (
		<Field label={t('모델', 'Model')} inline>
			<select
				value={publish.model ?? ''}
				onChange={(event) => publish.pick(Number(event.target.value))}
			>
				{publish.models.map((m) => (
					<option key={m.id} value={m.id}>{modelLabel(m)}</option>
				))}
			</select>
		</Field>
	);
}

function PreviewTabs({ preview }: { preview: ReleasePreview | null }): ReactElement
{
	const [tab, setTab] = useState<Tab>('card');
	return (
		<>
			<ChipGroup label={t('미리볼 파일', 'File to preview')}>
				{TABS.map(([key, name]) => (
					<ToggleChip key={key} pressed={tab === key} onClick={() => setTab(key)}>
						{name}
					</ToggleChip>
				))}
			</ChipGroup>
			<CodeBlock>{previewText(preview, tab)}</CodeBlock>
			{preview && (
				<p className="muted">
					{t('내려받아 푼 폴더를 올려요:', 'Upload the unpacked folder:')}{' '}
					<span className="mono">hf upload &lt;{t('사용자', 'user')}&gt;/{preview.name} &lt;{t('폴더', 'folder')}&gt;</span>
					{' '}· {t('올리기 전에 모델 카드의 라이선스를 확인해요.', 'Check the license in the model card before uploading.')}
				</p>
			)}
		</>
	);
}

/** 변환한 모델을 Hugging Face 에 올릴 패키지로 묶어요. 모델 카드 · NOTICE 는 기록에서 자동으로 써요. */
export function PublishCard(): ReactElement
{
	const publish = usePublish();
	const jobs = publish.model === null ? [] : releaseJobs(publish.jobs, publish.model);
	const busy = jobs.some((job) => job.status === 'queued' || job.status === 'running');
	const aside = (
		<Button variant="primary" onClick={publish.make} disabled={!publish.preview || busy}>
			{t('Hugging Face용 패키지 만들기', 'Make Hugging Face package')}
		</Button>
	);
	return (
		<Card title={t('공개 패키지 만들기', 'Make public package')} aside={aside}>
			<ModelPicker publish={publish} />
			<ul className="test-page__includes">
				{INCLUDES.map((line) => <li key={line}>{line}</li>)}
			</ul>
			{publish.error && <Alert>{publish.error}</Alert>}
			{publish.model !== null && <PreviewTabs preview={publish.preview} />}
			{jobs.length > 0 && (
				<ul className="test-page__releases" aria-label={t('만든 공개 패키지', 'Public packages made')}>
					{jobs.map((job) => <ReleaseRow key={job.id} job={job} />)}
				</ul>
			)}
		</Card>
	);
}
