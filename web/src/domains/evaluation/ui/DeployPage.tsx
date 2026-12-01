import './DeployPage.css';

import { type ReactElement, useState } from 'react';

import { formatPercent } from '@/shared/lib/format';
import { Alert, Badge, Button, Card, CodeBlock, Field, PageHeader, TechNote, TechNoteGrid } from '@/shared/ui';

import { convertModel, mergeModel } from '../api/evalApi';
import { type EvalData, useEvalData } from '../hooks/useEvalData';
import {
	converted,
	convertSource,
	experimentOf,
	type Format,
	FORMATS,
	type Quantization,
	snippet,
	trainedModels,
} from '../model/deploy';
import { experimentName } from '../model/records';
import { devScore } from '../model/scores';
import type { Experiment, ModelVersion } from '../model/types';
import { DeployTable, kindLabel } from './DeployTable';

function modelLabel(model: ModelVersion, experiment: Experiment | undefined): string
{
	const name = experiment ? `${experimentName(experiment.id)} · ` : '';
	return `${name}시드 ${model.seed ?? '-'} · ${kindLabel(model.kind)}`;
}

function ModelPicker({ data, chosen }: { data: EvalData; chosen: ModelVersion }): ReactElement
{
	const go = (id: string): void => window.location.assign(`#/deploy/${id}`);
	return (
		<Field label="학습 결과" inline>
			<select value={chosen.id} onChange={(e) => go(e.target.value)}>
				{trainedModels(data.models).map((model) => (
					<option key={model.id} value={model.id}>
						{modelLabel(model, experimentOf(model, data.models, data.experiments))}
					</option>
				))}
			</select>
		</Field>
	);
}

interface FormatProps
{
	data: EvalData;
	source: ModelVersion | undefined;
	chosen: Quantization;
	onChoose: (quantization: Quantization) => void;
}

/** 형식 하나의 고르기 칸이에요. 이미 변환했으면 dev CER 을 같이 보여줘요. */
function FormatOption(props: FormatProps & { format: Format }): ReactElement
{
	const { format, data, source, chosen, onChoose } = props;
	const made = source && converted(source, data.models, format.quantization);
	const found = made && devScore(data.scores, made);
	const on = chosen === format.quantization;
	return (
		<label className={`deploy-page__option${on ? ' deploy-page__option--on' : ''}`}>
			<input
				type="radio"
				name="format"
				checked={on}
				onChange={() => onChoose(format.quantization)}
			/>
			<span className="deploy-page__option-text">
				<b>{format.name}</b>
				<span className="muted">{format.desc}</span>
			</span>
			{made && <Badge tone="success">{found ? `dev ${formatPercent(found.cer)}` : '변환함'}</Badge>}
		</label>
	);
}

/** 고른 형식으로 바꾸는 버튼이에요. LoRA 를 아직 안 합쳤으면 합치기부터 해요. */
function ConvertButton(props: FormatProps & { root: ModelVersion }): ReactElement | null
{
	const { data, root, source, chosen } = props;
	const experiment = experimentOf(root, data.models, data.experiments);
	const busy = data.pending.some((job) => job.kind === 'merge' || job.kind === 'convert');
	if (!source)
	{
		const merge = (): void => data.run(() => mergeModel(root.id));
		return <Button onClick={merge} disabled={busy}>LoRA 합치기 먼저</Button>;
	}
	if (!experiment || converted(source, data.models, chosen))
	{
		return null;
	}
	const run = (): void => data.run(() => convertModel(source.id, experiment, chosen));
	return <Button variant="primary" onClick={run} disabled={busy}>변환 + dev 채점</Button>;
}

function UsageCard({ data, source, chosen }: Omit<FormatProps, 'onChoose'>): ReactElement
{
	const format = FORMATS.find((item) => item.quantization === chosen) ?? FORMATS[0];
	const made = source && converted(source, data.models, chosen);
	return (
		<Card title="이렇게 불러 써요">
			{made && format
				? (
					<>
						<CodeBlock>{snippet(made, format)}</CodeBlock>
						<p className="muted">
							모델 폴더는 WSL 안에 있어요. 다른 PC 에서 쓰려면 이 폴더를 통째로 복사해요.
						</p>
					</>
				)
				: <p className="muted">고른 형식으로 변환하면 faster-whisper 로 불러 쓰는 코드가 나와요.</p>}
		</Card>
	);
}

function DeployNotes(): ReactElement
{
	return (
		<TechNoteGrid>
			<TechNote title="int8 양자화가 뭐야?">
				<p>모델 속 숫자를 16비트에서 <b>8비트 정수로 줄이는 것</b>이에요. 크기 · 메모리가 절반 이하로 줄고 CPU 에서 훨씬 빨라져요.</p>
				<p>정확도는 보통 조금 떨어져서, 변환 뒤 같은 평가셋으로 <b>CER 을 한 번 더 재요</b>.</p>
			</TechNote>
			<TechNote title="GPU 형식도 CPU 로 채점해?">
				<p>
					네. 이 PC 의 ctranslate2 는 CUDA 12 용이라 학습 환경(CUDA 13)의 GPU 에서 돌지 않아요. 그래서 변환 모델
					채점은 모두 CPU 로 해요.
				</p>
				<p>fp16 형식은 CPU 에서 fp32 로 풀려서 돌아서, GPU 에서 돌릴 때와 점수가 조금 다를 수 있어요.</p>
			</TechNote>
			<TechNote title="화자 분리 · 바로 테스트는?">
				<p>
					파일을 넣어 바로 받아써 보기, 화자 분리, 용어 사전, API 서버는 <a href="#/test">10단계 테스트</a>에서 해요.
					공개 패키지 만들기는 M7 이에요.
				</p>
			</TechNote>
		</TechNoteGrid>
	);
}

function DeployView({ data, root }: { data: EvalData; root: ModelVersion }): ReactElement
{
	const [chosen, setChosen] = useState<Quantization>('int8');
	const source = convertSource(root, data.models);
	const experiment = experimentOf(root, data.models, data.experiments);
	const scores = data.scores.filter((score) => score.evalset === experiment?.evalset);
	const props = { data: { ...data, scores }, source, chosen, onChoose: setChosen };
	return (
		<>
			{data.pending.length > 0 && (
				<Alert tone="info">합치기 · 변환 · 채점 작업 {data.pending.length}개가 돌고 있어요. 끝나면 표가 바로 바뀌어요.</Alert>
			)}
			<Card title="어디서 돌릴까요?" aside={<ConvertButton {...props} root={root} />}>
				<div className="deploy-page__options" role="radiogroup" aria-label="변환 형식">
					{FORMATS.map((format) => (
						<FormatOption key={format.quantization} format={format} {...props} />
					))}
				</div>
			</Card>
			<Card title="배포 형식별 dev CER">
				<DeployTable root={root} models={data.models} scores={scores} />
				<p className="muted">
					학습 원본보다 0.5%p 넘게 나빠지면 나빠짐이에요.
					평가셋 {experiment?.evalset} · 규칙서 {experiment?.rulebook} 으로 채점해요.
				</p>
			</Card>
			<UsageCard {...props} />
		</>
	);
}

/** 9단계 변환 · 배포: 학습 결과를 돌릴 곳에 맞는 형식으로 바꾸고, 다시 채점하고, 불러 쓰는 법을 봐요. */
export function DeployPage({ modelId }: { modelId: number | null }): ReactElement
{
	const data = useEvalData();
	const roots = trainedModels(data.models);
	const root = roots.find((model) => model.id === modelId) ?? roots[0];
	const empty = data.loaded ? '아직 학습을 마친 모델이 없어요. 7단계에서 학습하면 여기서 변환해요.' : '불러오는 중…';
	return (
		<div className="deploy-page">
			<PageHeader step={9} title="변환 · 배포" aside={root && <ModelPicker data={data} chosen={root} />}>
				학습한 모델을 돌릴 곳에 맞게 바꾸고, 바꾼 형식으로 정확도를 다시 재요.
			</PageHeader>
			{data.error && <Alert>{data.error}</Alert>}
			{root ? <DeployView key={root.id} data={data} root={root} /> : <Card><p className="muted">{empty}</p></Card>}
			<DeployNotes />
		</div>
	);
}
