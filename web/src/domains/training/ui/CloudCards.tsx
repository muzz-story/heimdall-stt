import { type ReactElement, useState } from 'react';

import { t } from '@/shared/i18n';
import { formatBytes } from '@/shared/lib/format';
import {
	Alert,
	Badge,
	Button,
	Card,
	ChipGroup,
	CodeBlock,
	JobStatusBadge,
	ProgressBar,
	ToggleChip,
} from '@/shared/ui';

import { makePack, packUrl, uploadResult } from '../api/cloudApi';
import type { CloudJobs } from '../hooks/useCloud';
import { droppedText, importedSeeds, packFile, type PackPreview } from '../model/cloud';
import { isActive } from '../model/job';
import type { Job } from '../model/types';

const FILES: [string, string][] = [
	['run.sh', t('설치 → 20스텝 예상 시간 → 시드마다 학습 → result.tgz', 'install → 20-step estimate → train per seed → result.tgz')],
	['heimdall-core/', t('이 PC 에서 쓰던 학습 코어 그대로', 'the same training core as on this PC')],
	['data/experiments/…/config.yaml', t('모델 · 프리셋 · 증강 등 모든 설정', 'every setting: model, preset, augmentation')],
	['data/experiments/…/env.lock', t('라이브러리 버전 고정 (pip -c)', 'pinned library versions (pip -c)')],
	['data/datasets/… · evalsets/…/dev', t('학습 · dev manifest (test 는 안 넣어요)', 'train and dev manifests (never test)')],
	['data/rulebooks/…', t('dev 채점에 쓰는 전사 규칙서', 'transcription rulebook for dev scoring')],
	['data/clips/', t('음성 (포함을 골랐을 때)', 'audio (when included)')],
	['README.md · pack.json', t('실행 방법 · 어느 실험 · 데이터로 묶었는지', 'how to run, which experiment and data')],
];

interface AudioProps
{
	audio: boolean;
	bytes: number | undefined;
	onChange: (audio: boolean) => void;
}

function AudioChoice({ audio, bytes, onChange }: AudioProps): ReactElement
{
	const size = bytes === undefined ? '…' : formatBytes(bytes);
	const options: [boolean, string, string][] = [
		[true, t('음성까지 포함', 'Include audio'), t(`zip 하나로 끝 · 음성 ${size}`, `one zip does it all · audio ${size}`)],
		[false, t('목록만 포함', 'Lists only'), t('음성은 clips/ 를 클라우드에 직접 올려요', 'upload clips/ to the cloud yourself')],
	];
	return (
		<div className="cloud-page__options" role="radiogroup" aria-label={t('음성 포함 방식', 'Audio packing')}>
			{options.map(([value, name, desc]) => (
				<label key={name} className={`cloud-page__option${audio === value ? ' cloud-page__option--on' : ''}`}>
					<input type="radio" name="audio" checked={audio === value} onChange={() => onChange(value)} />
					<span><b>{name}</b> <span className="muted">· {desc}</span></span>
				</label>
			))}
		</div>
	);
}

function PackRow({ job }: { job: Job }): ReactElement
{
	const progress = job.progress;
	return (
		<li className="cloud-page__job">
			<span className="mono">{packFile(job) || `#${job.id}`}</span>
			<JobStatusBadge status={job.status} />
			{job.status === 'done' && (
				<>
					<span className="muted mono">{formatBytes(Number(job.result?.bytes ?? 0))}</span>
					<a className="cloud-page__download" href={packUrl(job.id)} download>{t('내려받기', 'Download')}</a>
				</>
			)}
			{isActive(job.status) && progress && (
				<span className="cloud-page__progress">
					<ProgressBar value={progress.step} max={progress.of} label={t('음성 묶기', 'Packing audio')} />
					<span className="muted mono">{progress.step} / {progress.of}</span>
				</span>
			)}
			{job.error && <span className="cloud-page__error">{job.error}</span>}
		</li>
	);
}

interface PackCardProps
{
	experiment: number;
	preview: PackPreview | null;
	packs: Job[];
	cloud: CloudJobs;
}

/** 무엇을 묶을지 고르고 패키지를 만들어요. 업로드를 막은 출처는 장부대로 빠져요. */
export function PackCard({ experiment, preview, packs, cloud }: PackCardProps): ReactElement
{
	const [audio, setAudio] = useState(true);
	const dropped = preview ? droppedText(preview.dropped) : '';
	const busy = packs.some((job) => isActive(job.status));
	const make = (): void => cloud.run(() => makePack(experiment, audio));
	const aside = (
		<Button variant="primary" onClick={make} disabled={!preview || busy}>{t('패키지 만들기', 'Make package')}</Button>
	);
	return (
		<Card title={t('무엇을 묶을까요?', 'What goes in?')} aside={aside}>
			{preview && (
				<p className="muted">
					{t(
						`학습 ${preview.clips.train.toLocaleString()}클립 · dev ${preview.clips.dev.toLocaleString()}클립 · 시드 ${preview.seeds.join(', ')}. test 는 넣지 않아요.`,
						`${preview.clips.train.toLocaleString()} training clips · ${preview.clips.dev.toLocaleString()} dev clips · seeds ${preview.seeds.join(', ')}. Test is never included.`,
					)}
				</p>
			)}
			<AudioChoice audio={audio} bytes={preview?.audio_bytes} onChange={setAudio} />
			{dropped && (
				<Alert tone="info">
					{t(
						`출처 장부에서 외부 업로드를 막은 클립은 빼고 묶어요: ${dropped}. 클라우드 결과는 이만큼 적은 데이터로 학습해요.`,
						`Clips whose source blocks outside upload are left out: ${dropped}. The cloud run trains on that much less data.`,
					)}
				</Alert>
			)}
			{packs.length > 0 && (
				<ul className="cloud-page__jobs" aria-label={t('만든 패키지', 'Packages made')}>
					{packs.map((job) => <PackRow key={job.id} job={job} />)}
				</ul>
			)}
		</Card>
	);
}

/** 패키지에 들어가는 파일이에요. */
export function FilesCard(): ReactElement
{
	return (
		<Card title={t('패키지에 들어가는 것', 'What the package holds')} aside={<Badge tone="success">{t('토큰 · 키 없음', 'No tokens or keys')}</Badge>}>
			<dl className="cloud-page__files">
				{FILES.map(([name, desc]) => (
					<div key={name} className="cloud-page__file">
						<dt className="mono">{name}</dt>
						<dd className="muted">{desc}</dd>
					</div>
				))}
			</dl>
		</Card>
	);
}

/** run.sh · config.yaml · README.md 미리보기예요. */
export function PreviewCard({ preview }: { preview: PackPreview | null }): ReactElement
{
	const [tab, setTab] = useState<'run_sh' | 'config' | 'readme'>('run_sh');
	const tabs: [typeof tab, string][] = [['run_sh', 'run.sh'], ['config', 'config.yaml'], ['readme', 'README.md']];
	return (
		<Card title={t('코드 미리보기', 'Code preview')}>
			<ChipGroup label={t('미리볼 파일', 'File to preview')}>
				{tabs.map(([key, name]) => (
					<ToggleChip key={key} pressed={tab === key} onClick={() => setTab(key)}>
						{name}
					</ToggleChip>
				))}
			</ChipGroup>
			<CodeBlock>{preview ? preview[tab] : t('불러오는 중…', 'Loading…')}</CodeBlock>
		</Card>
	);
}

const GPUS: [string, string][] = [
	[t('turbo 전체 학습 · large-v3 LoRA', 'turbo full · large-v3 LoRA'), t('24GB 이상', '24GB or more')],
	[t('large-v3 전체 학습', 'large-v3 full'), '80GB'],
	[t('small · turbo LoRA (이 PC 로도 돼요)', 'small · turbo LoRA (works on this PC too)'), t('8GB 이상', '8GB or more')],
];

/** 빌릴 GPU 안내예요. 예상 시간은 클라우드에서 20스텝을 돌려 봐야 알아요. */
export function GpuCard(): ReactElement
{
	return (
		<Card title={t('어떤 GPU 를 빌리면 돼요?', 'Which GPU should I rent?')}>
			<dl className="cloud-page__files">
				{GPUS.map(([what, vram]) => (
					<div key={what} className="cloud-page__file">
						<dt>{what}</dt>
						<dd className="mono">{vram}</dd>
					</div>
				))}
			</dl>
			<p className="muted">
				{t(
					<>
						예상 시간은 run.sh 가 처음 20스텝을 돌려 <span className="mono">bench</span> 줄로 알려줘요.
						리눅스 + NVIDIA GPU + CUDA 면 어느 클라우드든 같아요.
					</>,
					<>
						run.sh runs the first 20 steps and reports the estimate on a <span className="mono">bench</span> line.
						Any cloud with Linux, an NVIDIA GPU and CUDA works the same.
					</>,
				)}
			</p>
		</Card>
	);
}

interface ResultCardProps
{
	experiment: number;
	results: Job[];
	cloud: CloudJobs;
}

function ResultRow({ job, experiment }: { job: Job; experiment: number }): ReactElement
{
	return (
		<li className="cloud-page__job">
			<span className="mono">#{job.id} result.tgz</span>
			<JobStatusBadge status={job.status} />
			{job.status === 'done' && (
				<span>
					{importedSeeds(job)} {t('가져옴 · dev 채점을 줄 세웠어요', 'imported · dev scoring queued')} ·{' '}
					<a href={`#/evaluate/${experiment}`}>{t('평가 화면', 'Evaluation')}</a>
				</span>
			)}
			{job.error && <span className="cloud-page__error">{job.error}</span>}
		</li>
	);
}

/** 클라우드에서 받은 result.tgz 를 넣어요. 시드마다 모델로 등록하고 이 PC 의 dev 로 다시 채점해요. */
export function ResultCard({ experiment, results, cloud }: ResultCardProps): ReactElement
{
	const pick = (files: FileList | null): void =>
	{
		const file = files?.[0];
		if (file)
		{
			cloud.run(() => uploadResult(file));
		}
	};
	return (
		<Card title={t('결과 가져오기', 'Import result')}>
			<label className="cloud-page__drop">
				<span className="muted">
					{t(
						<>클라우드에서 받은 <b className="mono">result.tgz</b> 를 골라요</>,
						<>Pick the <b className="mono">result.tgz</b> you got from the cloud</>,
					)}
				</span>
				<span className="cloud-page__pick">{t('파일 선택', 'Choose file')}</span>
				<input
					type="file"
					accept=".tgz,.gz,application/gzip"
					className="sr-only"
					onChange={(event) => pick(event.target.files)}
				/>
			</label>
			<p className="muted">
				{t(
					'시드마다 모델로 등록하고, 이 PC 의 dev 로 CER 을 다시 재요. 변환은 9단계에서 해요.',
					'Each seed is registered as a model and its CER is measured again on this PC\'s dev. Conversion happens in step 9.',
				)}
			</p>
			{results.length > 0 && (
				<ul className="cloud-page__jobs" aria-label={t('가져온 결과', 'Imported results')}>
					{results.map((job) => (
						<ResultRow key={job.id} job={job} experiment={experiment} />
					))}
				</ul>
			)}
		</Card>
	);
}
