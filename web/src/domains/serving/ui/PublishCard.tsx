import { type ReactElement, useState } from 'react';

import { formatBytes } from '@/shared/lib/format';
import { Alert, Badge, Button, Card, ChipGroup, CodeBlock, Field, type Tone, ToggleChip } from '@/shared/ui';

import { releaseUrl } from '../api/publishApi';
import { type Publish, usePublish } from '../hooks/usePublish';
import { modelLabel, type ReleaseJob, releaseJobs, type ReleasePreview, type ReleaseStatus } from '../model/publish';

const STATUS: Record<ReleaseStatus, [string, Tone]> = {
	queued: ['대기', 'neutral'],
	running: ['진행 중', 'primary'],
	done: ['완료', 'success'],
	failed: ['실패', 'warning'],
	canceled: ['중지됨', 'neutral'],
};

const INCLUDES = [
	'모델 카드 자동 작성 (학습 레시피 · 평가 결과 포함)',
	'데이터 출처 장부 첨부 · 학습 데이터(음성 · 정답)는 넣지 않아요',
	'라이선스 표기 (Whisper MIT · 화자 분리 엔진 출처)',
	'GPU 라이브러리(cuDNN · cuBLAS)는 넣지 않고 설치 안내만 (NVIDIA 약관)',
];

type Tab = 'card' | 'notice' | 'files';

const TABS: [Tab, string][] = [['card', 'README.md'], ['notice', 'NOTICE'], ['files', '파일']];

function previewText(preview: ReleasePreview | null, tab: Tab): string
{
	if (!preview)
	{
		return '불러오는 중…';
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
					<a href={releaseUrl(job.id)} download>내려받기</a>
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
		return <p className="muted">묶을 모델이 아직 없어요. 학습한 모델을 9단계에서 변환해요.</p>;
	}
	return (
		<Field label="모델" inline>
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
			<ChipGroup label="미리볼 파일">
				{TABS.map(([key, name]) => (
					<ToggleChip key={key} pressed={tab === key} onClick={() => setTab(key)}>
						{name}
					</ToggleChip>
				))}
			</ChipGroup>
			<CodeBlock>{previewText(preview, tab)}</CodeBlock>
			{preview && (
				<p className="muted">
					내려받아 푼 폴더를 올려요:{' '}
					<span className="mono">hf upload &lt;사용자&gt;/{preview.name} &lt;폴더&gt;</span>
					{' '}· 올리기 전에 모델 카드의 라이선스를 확인해요.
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
			Hugging Face용 패키지 만들기
		</Button>
	);
	return (
		<Card title="공개 패키지 만들기" aside={aside}>
			<ModelPicker publish={publish} />
			<ul className="test-page__includes">
				{INCLUDES.map((line) => <li key={line}>{line}</li>)}
			</ul>
			{publish.error && <Alert>{publish.error}</Alert>}
			{publish.model !== null && <PreviewTabs preview={publish.preview} />}
			{jobs.length > 0 && (
				<ul className="test-page__releases" aria-label="만든 공개 패키지">
					{jobs.map((job) => <ReleaseRow key={job.id} job={job} />)}
				</ul>
			)}
		</Card>
	);
}
