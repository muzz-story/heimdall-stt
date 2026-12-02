import './CloudPage.css';

import { type ReactElement, useEffect, useState } from 'react';

import { t } from '@/shared/i18n';
import { errorText } from '@/shared/api/http';
import { Alert, Card, Field, PageHeader, TechNote, TechNoteGrid } from '@/shared/ui';

import { fetchExperiments } from '../api/jobApi';
import { useCloudJobs, usePackPreview } from '../hooks/useCloud';
import { packJobs, resultJobs } from '../model/cloud';
import type { ExperimentRecord } from '../model/types';
import { FilesCard, GpuCard, PackCard, PreviewCard, ResultCard } from './CloudCards';

const FLOW: [string, string][] = [
	[t('패키지 만들기', 'Make the package'), t('이 화면', 'this screen')],
	[t('GPU 빌리기', 'Rent a GPU'), t('클라우드 콘솔', 'cloud console')],
	[t('올리고 실행', 'Upload and run'), t('bash run.sh 한 줄', 'one line: bash run.sh')],
	[t('결과 받기', 'Get the result'), 'result.tgz'],
	[t('스튜디오로 가져오기', 'Import into the studio'), t('평가 · 배포로 이어져요', 'continues to evaluation and deploy')],
];

function experimentName(id: number): string
{
	return `exp-${String(id).padStart(3, '0')}`;
}

function Flow(): ReactElement
{
	return (
		<ol className="cloud-page__flow" aria-label={t('진행 순서', 'Steps')}>
			{FLOW.map(([title, where], index) => (
				<li key={title} className="cloud-page__flow-step">
					<span className="cloud-page__flow-number">{index + 1}</span>
					<span><b>{title}</b><span className="muted">{where}</span></span>
				</li>
			))}
		</ol>
	);
}

interface PickerProps
{
	experiments: ExperimentRecord[];
	chosen: number;
}

function ExperimentPicker({ experiments, chosen }: PickerProps): ReactElement
{
	const go = (id: string): void => window.location.assign(`#/train/cloud/${id}`);
	return (
		<Field label={t('실험', 'Experiment')} inline>
			<select value={chosen} onChange={(event) => go(event.target.value)}>
				{experiments.map(({ id, config }) => (
					<option key={id} value={id}>
						{experimentName(id)} · {config.base_model} · {config.method}
					</option>
				))}
			</select>
		</Field>
	);
}

function CloudNotes(): ReactElement
{
	return (
		<TechNoteGrid>
			<TechNote title={t('왜 패키지로 묶어?', 'Why bundle a package?')}>
				{t(
					<p>
						같은 결과를 다시 만들 수 있어야 연구가 자산이 돼요. 그래서
						<b> 라이브러리 버전 · 설정 · 시드 · 데이터 목록</b>을 고정해서 넣어요.
					</p>,
					<p>
						Research is only an asset if results can be reproduced. So
						<b> library versions, settings, seeds and data lists</b> are pinned inside.
					</p>,
				)}
				{t(
					<p>이 PC 와 <b>같은 학습 코어</b>라서, 결과가 다르면 GPU 차이만 의심하면 돼요.</p>,
					<p>It is <b>the same training core</b> as on this PC, so a different result can
						only come from the GPU.</p>,
				)}
			</TechNote>
			<TechNote title={t('토큰은 왜 안 넣어?', 'Why no tokens?')}>
				<p>
					{t(
						'허깅페이스 토큰이나 클라우드 키가 zip 에 들어가면, 파일이 새는 순간 계정이 털려요.',
						'If a Hugging Face token or cloud key sits in the zip, the account is lost the moment the file leaks.',
					)}
				</p>
				{t(
					<p>그래서 패키지엔 넣지 않고, 필요할 때만 클라우드에서 <b>환경변수</b>(<span className="mono">HF_TOKEN</span>)로 직접 입력해요.</p>,
					<p>So they stay out of the package; when needed, set an <b>environment variable</b> (<span className="mono">HF_TOKEN</span>) in the cloud yourself.</p>,
				)}
			</TechNote>
			<TechNote title={t('클라우드 비용 아끼는 법', 'Saving on cloud costs')}>
				{t(
					<p>레시피는 <b>이 PC 에서 먼저</b> 작은 모델로 찾고, 정한 것만 클라우드로 보내요.</p>,
					<p>Find the recipe <b>on this PC first</b> with a small model, and send only
						the settled one to the cloud.</p>,
				)}
				{t(
					<p>끝나면 result.tgz 를 받고 <b>인스턴스를 꼭 꺼요</b>. 켜 두면 계속 과금돼요.</p>,
					<p>When done, download result.tgz and <b>always shut the instance down</b>.
						Left running, it keeps billing.</p>,
				)}
			</TechNote>
		</TechNoteGrid>
	);
}

function CloudView({ experiment }: { experiment: number }): ReactElement
{
	const cloud = useCloudJobs();
	const { preview, error } = usePackPreview(experiment);
	const packs = packJobs(cloud.jobs, experiment);
	const results = resultJobs(cloud.jobs, experiment);
	return (
		<>
			{(error || cloud.error) && <Alert>{error || cloud.error}</Alert>}
			<div className="cloud-page__columns">
				<div className="cloud-page__column">
					<PackCard experiment={experiment} preview={preview} packs={packs}
						cloud={cloud} />
					<FilesCard />
				</div>
				<div className="cloud-page__column cloud-page__column--wide">
					<PreviewCard preview={preview} />
					<GpuCard />
					<ResultCard experiment={experiment} results={results} cloud={cloud} />
				</div>
			</div>
		</>
	);
}

/** 7-1 클라우드 학습 패키지: 이 PC 로 버거운 학습을 zip 으로 묶어 클라우드 GPU 에서 돌리고, 결과를 다시 가져와요. */
export function CloudPage({ experimentId }: { experimentId: number | null }): ReactElement
{
	const [experiments, setExperiments] = useState<ExperimentRecord[] | null>(null);
	const [error, setError] = useState('');
	useEffect(() =>
	{
		fetchExperiments()
			.then(setExperiments)
			.catch((reason: unknown) => setError(errorText(reason)));
	}, []);
	const chosen = experiments?.find((item) => item.id === experimentId) ?? experiments?.[0];
	const aside = chosen && experiments && (
		<ExperimentPicker experiments={experiments} chosen={chosen.id} />
	);
	return (
		<div className="cloud-page">
			<PageHeader step={7} title={t('클라우드 학습 패키지', 'Cloud training package')} aside={aside}>
				{t(
					'이 PC 로 버거운 학습은 클라우드 GPU 에서 돌려요. 코드 · 설정 · 데이터 목록을 zip 하나로 받아 그대로 실행하면 돼요.',
					'Training too heavy for this PC runs on a cloud GPU. Code, settings and data lists come as one zip you run as is.',
				)}
			</PageHeader>
			<Flow />
			{error && <Alert>{error}</Alert>}
			{chosen
				? <CloudView key={chosen.id} experiment={chosen.id} />
				: experiments && (
					<Card>
						<p className="muted">
							{t(
								<>아직 실험이 없어요. <a href="#/train/new">새 실험</a>을 만들면 여기서 묶어요.</>,
								<>No experiments yet. Create a <a href="#/train/new">new experiment</a> to bundle it here.</>,
							)}
						</p>
					</Card>
				)}
			<CloudNotes />
		</div>
	);
}
