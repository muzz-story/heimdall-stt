import type { ReactElement } from 'react';
import { useState } from 'react';

import { t } from '@/shared/i18n';
import { Alert, PageHeader, TechNote, TechNoteGrid } from '@/shared/ui';

import { fetchSources } from '../api/importApi';
import { fetchVersions } from '../api/pipelineApi';
import { useEvalsetPreview } from '../hooks/useEvalsetPreview';
import { useStep } from '../hooks/useStep';
import { RATIOS } from '../model/pipeline';
import { type ImportJob, sourceRows } from '../model/sources';
import { CoverageCard, DatasetCard, RulesCard, SplitCard, type Versions } from './EvalsetCards';
import { JobList } from './JobList';

const KINDS = ['evalset', 'dataset'] as const;

async function loadVersions(): Promise<Versions>
{
	const [versions, sources] = await Promise.all([fetchVersions(), fetchSources()]);
	return { ...versions, sources: sourceRows(sources) };
}

function versionJob(job: ImportJob): string
{
	return `${job.kind === 'evalset' ? t('평가셋', 'Eval set') : t('데이터셋', 'Dataset')} ${String(job.input.name ?? '')}`;
}

function versionResult(job: ImportJob): string
{
	return job.status === 'done' ? t('잠갔어요', 'Locked') : '';
}

function EvalsetNotes(): ReactElement
{
	return (
		<TechNoteGrid>
			<TechNote title={t('데이터 누수가 뭐야?', 'What is data leakage?')}>
				{t(
					<p>시험 문제를 미리 보고 시험 치는 것과 같아요. 평가셋 문장이 학습에 섞이면 점수는 좋게 나오는데 <b>실제 실력은
						그대로</b>예요.</p>,
					<p>
						It is like seeing the exam before taking it. If eval sentences leak into
						training, the score looks good while <b>the real skill stays the same</b>.
					</p>,
				)}
				<p>
					{t(
						'같은 사람 목소리가 양쪽에 있어도 비슷한 문제가 생겨서, 화자 단위로 나눠요.',
						'The same voice on both sides causes a similar problem, so the split is by speaker.',
					)}
				</p>
			</TechNote>
			<TechNote title={t('dev 와 test 는 왜 나눠?', 'Why separate dev and test?')}>
				{t(
					<p>같은 시험지로 수십 번 고르다 보면 실력이 아니라 <b>그 시험지에 운 좋게 맞는 모델</b>을 고르게 돼요.</p>,
					<p>Choosing dozens of times on the same exam ends up picking <b>a model that
						happens to fit that exam</b>, not real skill.</p>,
				)}
				<p>
					{t(
						'그래서 고르는 건 dev 로 하고, test 는 마지막에 한 번만 열어요. test 가 dev 보다 많이 나쁘면 dev 에 맞춰버렸다는 신호예요.',
						'So choose with dev and open test only once at the end. If test is much worse than dev, you fitted dev.',
					)}
				</p>
			</TechNote>
			<TechNote title={t('합성 음성은 왜 시험에 안 써?', 'Why no synthetic speech in the exam?')}>
				{t(
					<p>TTS 음성은 너무 또박또박하고 깨끗해요. 망설임 · 겹침 · 잡음이 없어서 <b>점수가 실제보다 좋게</b> 나와요.</p>,
					<p>TTS speech is too crisp and clean. Without hesitation, overlap or
						noise, <b>scores come out better than reality</b>.</p>,
				)}
				<p>
					{t(
						'그래서 합성 음성은 학습 재료로만 쓰고, 시험지는 사람이 실제로 말한 녹음으로만 만들어요.',
						'So synthetic speech is used only for training, and exams are made only from real human recordings.',
					)}
				</p>
			</TechNote>
			<TechNote title={t('평가셋은 왜 고정해?', 'Why freeze the eval set?')}>
				{t(
					<p>시험지가 매번 바뀌면 v1 과 v2 중 뭐가 나은지 비교할 수 없어요. <b>같은 시험지</b>로 채점해야 좋아졌다고 말할 수
						있어요.</p>,
					<p>
						If the exam keeps changing, you can't tell whether v1 or v2 is better. Only
						<b> the same exam</b> shows improvement.
					</p>,
				)}
				<p>
					{t(
						'범위를 늘리고 싶으면 기존 걸 고치지 말고 다음 버전을 새로 만들어요.',
						'To widen it, don\'t edit the old one; make the next version.',
					)}
				</p>
			</TechNote>
		</TechNoteGrid>
	);
}

/** 5단계 평가셋 만들기: 화자 단위로 dev · test 를 나눠 잠그고, 그 화자를 뺀 학습 데이터셋을 만들어요. */
export function EvalsetPage(): ReactElement
{
	const step = useStep(loadVersions, KINDS);
	const [ratio, setRatio] = useState<number>(RATIOS[2]);
	const [general, setGeneral] = useState<string[]>([]);
	const { preview, error } = useEvalsetPreview(ratio, general, step.data);
	return (
		<div className="data-step">
			<PageHeader step={5} title={t('평가셋 만들기', 'Eval set')}>
				{t(
					'모델 실력을 재는 "시험지"를 따로 떼어 잠가요. 시험지는 학습에 절대 쓰지 않아요.',
					'Set aside and lock the "exam" that measures the model. It is never used for training.',
				)}
			</PageHeader>
			{step.error && <Alert>{step.error}</Alert>}
			<div className="data-step__grid">
				<SplitCard
					step={step}
					ratio={ratio}
					onRatio={setRatio}
					general={general}
					onGeneral={setGeneral}
					preview={preview}
					error={error}
				/>
				<RulesCard preview={preview} />
				<CoverageCard preview={preview} />
				<DatasetCard step={step} />
			</div>
			<JobList
				title={t('평가셋 · 데이터셋 작업', 'Eval set · dataset jobs')}
				jobs={step.jobs}
				name={versionJob}
				result={versionResult}
				run={step.run}
			/>
			<EvalsetNotes />
			<a className="data-step__next" href="#/models">{t('모델 선택으로 이동 →', 'Go to Choose a model →')}</a>
		</div>
	);
}
