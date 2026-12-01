import './CloudPage.css';

import { type ReactElement, useEffect, useState } from 'react';

import { errorText } from '@/shared/api/http';
import { Alert, Card, Field, PageHeader, TechNote, TechNoteGrid } from '@/shared/ui';

import { fetchExperiments } from '../api/jobApi';
import { useCloudJobs, usePackPreview } from '../hooks/useCloud';
import { packJobs, resultJobs } from '../model/cloud';
import type { ExperimentRecord } from '../model/types';
import { FilesCard, GpuCard, PackCard, PreviewCard, ResultCard } from './CloudCards';

const FLOW: [string, string][] = [
	['패키지 만들기', '이 화면'],
	['GPU 빌리기', '클라우드 콘솔'],
	['올리고 실행', 'bash run.sh 한 줄'],
	['결과 받기', 'result.tgz'],
	['스튜디오로 가져오기', '평가 · 배포로 이어져요'],
];

function experimentName(id: number): string
{
	return `exp-${String(id).padStart(3, '0')}`;
}

function Flow(): ReactElement
{
	return (
		<ol className="cloud-page__flow" aria-label="진행 순서">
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
		<Field label="실험" inline>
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
			<TechNote title="왜 패키지로 묶어?">
				<p>
					같은 결과를 다시 만들 수 있어야 연구가 자산이 돼요. 그래서
					<b> 라이브러리 버전 · 설정 · 시드 · 데이터 목록</b>을 고정해서 넣어요.
				</p>
				<p>이 PC 와 <b>같은 학습 코어</b>라서, 결과가 다르면 GPU 차이만 의심하면 돼요.</p>
			</TechNote>
			<TechNote title="토큰은 왜 안 넣어?">
				<p>허깅페이스 토큰이나 클라우드 키가 zip 에 들어가면, 파일이 새는 순간 계정이 털려요.</p>
				<p>그래서 패키지엔 넣지 않고, 필요할 때만 클라우드에서 <b>환경변수</b>(<span className="mono">HF_TOKEN</span>)로 직접 입력해요.</p>
			</TechNote>
			<TechNote title="클라우드 비용 아끼는 법">
				<p>레시피는 <b>이 PC 에서 먼저</b> 작은 모델로 찾고, 정한 것만 클라우드로 보내요.</p>
				<p>끝나면 result.tgz 를 받고 <b>인스턴스를 꼭 꺼요</b>. 켜 두면 계속 과금돼요.</p>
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
			<PageHeader step={7} title="클라우드 학습 패키지" aside={aside}>
				이 PC 로 버거운 학습은 클라우드 GPU 에서 돌려요. 코드 · 설정 · 데이터 목록을 zip 하나로 받아 그대로 실행하면 돼요.
			</PageHeader>
			<Flow />
			{error && <Alert>{error}</Alert>}
			{chosen
				? <CloudView key={chosen.id} experiment={chosen.id} />
				: experiments && (
					<Card>
						<p className="muted">아직 실험이 없어요. <a href="#/train/new">새 실험</a>을 만들면 여기서 묶어요.</p>
					</Card>
				)}
			<CloudNotes />
		</div>
	);
}
