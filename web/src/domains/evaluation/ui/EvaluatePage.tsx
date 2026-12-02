import './EvaluatePage.css';

import type { ReactElement } from 'react';

import { t } from '@/shared/i18n';
import { Alert, Button, Card, Field, PageHeader } from '@/shared/ui';

import { convertModel, mergeModel, openTest, queueEvaluation } from '../api/evalApi';
import { type EvalData, useEvalData } from '../hooks/useEvalData';
import { useEvalset } from '../hooks/useEvalset';
import { experimentName } from '../model/records';
import {
	candidateScore,
	devEnvs,
	devScore,
	missingEvaluations,
	openSplits,
	pair,
	seedModels,
} from '../model/scores';
import { type Check, holdCheck, rangeCheck, seedCheck, summarize } from '../model/trust';
import type { Evalset, Experiment, ModelVersion } from '../model/types';
import { DeployCard } from './DeployCard';
import { EvalJobs } from './EvalJobs';
import { EnvBars, type EnvRow } from './EnvBars';
import { EvalNotes } from './EvalNotes';
import { SentenceCard } from './SentenceCard';
import { TrustCard, type TestLockProps } from './TrustCard';
import { VerdictBanner } from './VerdictBanner';

interface PickerProps
{
	experiments: Experiment[];
	chosen: number;
}

function ExperimentPicker({ experiments, chosen }: PickerProps): ReactElement
{
	const go = (id: string): void => window.location.assign(`#/evaluate/${id}`);
	return (
		<Field label={t('실험', 'Experiment')} inline>
			<select value={chosen} onChange={(e) => go(e.target.value)}>
				{experiments.map((item) => (
					<option key={item.id} value={item.id}>
						{experimentName(item.id)} · {item.config.base_model} · {item.config.method}
					</option>
				))}
			</select>
		</Field>
	);
}

function lead(experiment: Experiment | undefined, evalset: Evalset | null): string
{
	const book = experiment ? ` ${experiment.rulebook}` : '';
	const rule = t(
		`채점 전에 전사 규칙서${book}로 글자를 맞추고(정규화), 지표는 CER(글자 오류율)이에요.`,
		`Before scoring, text is normalized with the transcription rulebook${book}; the metric is CER (character error rate).`,
	);
	if (!experiment || !evalset)
	{
		return `${t('고르는 건 dev, 최종 발표는 test 로 해요.', 'Choose with dev; report finally with test.')} ${rule}`;
	}
	const { dev, test } = evalset.info;
	const [devClips, testClips] = [dev?.clips ?? 0, test?.clips ?? 0];
	return `${t(
		`고르는 건 dev(${devClips}클립), 최종 발표는 test(${testClips}클립)로 해요.`,
		`Choose with dev (${devClips} clips); report finally with test (${testClips} clips).`,
	)} ${rule}`;
}

function trustChecks(data: EvalData, experiment: Experiment, mine: ModelVersion[]): Check[]
{
	const dev = pair(data.scores, experiment, mine, 'dev');
	return [
		rangeCheck(dev),
		seedCheck(dev.mine),
		holdCheck(t('일반 성능', 'General skill'), pair(data.scores, experiment, mine, 'general'), {
			ok: t('망각 없음', 'No forgetting'),
			bad: t('나빠짐', 'Worse'),
			desc: t('공개 데이터(다른 화자 · 말투)에서 원본보다 나빠지지 않았는지 봐요', 'Checks it got no worse than the original on public data (other speakers, styles)'),
		}),
		holdCheck(t('긴 파일', 'Long files'), pair(data.scores, experiment, mine, 'longform'), {
			ok: t('통과', 'Pass'),
			bad: t('주의', 'Caution'),
			desc: t('30분 넘는 녹음에서 반복 · 환각으로 나빠지지 않았는지 봐요', 'Checks recordings over 30 minutes didn\'t get worse from repetition or hallucination'),
		}),
	];
}

function envRows(data: EvalData, experiment: Experiment, mine: ModelVersion[]): EnvRow[]
{
	const total = { label: t('전체', 'All'), pair: pair(data.scores, experiment, mine, 'dev') };
	const envs = devEnvs(data.scores, experiment.evalset);
	// 환경이 하나뿐이면 전체와 같은 줄이라 나누지 않아요
	if (envs.length < 2)
	{
		return [total];
	}
	return [total, ...envs.map((env) => ({
		label: env,
		pair: pair(data.scores, experiment, mine, 'dev', env),
	}))];
}

interface ViewProps
{
	data: EvalData;
	experiment: Experiment;
	evalset: Evalset | null;
}

type StatusProps = Pick<ViewProps, 'data' | 'experiment'> & { mine: ModelVersion[] };

function Status({ data, experiment, mine }: StatusProps): ReactElement | null
{
	const seeds = experiment.seeds.length;
	if (data.pending.length > 0)
	{
		return (
			<Alert tone="info">
				{t(
					`채점 · 변환 작업 ${data.pending.length}개가 돌고 있어요. 진행 · 지금 하는 일은 아래 "채점 작업" 에서 봐요. 끝나면 점수가 바로 바뀌어요.`,
					`${data.pending.length} scoring or conversion jobs are running. See progress and the current step under "Scoring jobs" below. Scores update when they finish.`,
				)}
			</Alert>
		);
	}
	if (mine.length === 0)
	{
		return (
			<Alert tone="info">
				{t(
					<>이 실험은 아직 학습을 마친 모델이 없어요. <a href="#/train">학습 화면</a>에서 학습이 끝나면 채점할 수 있어요.</>,
					<>This experiment has no trained model yet. It can be scored once training finishes on the <a href="#/train">training screen</a>.</>,
				)}
			</Alert>
		);
	}
	return seeds < 3
		? (
			<Alert tone="info">
				{t(
					`시드 ${seeds}회 실험이에요. 중요한 비교는 시드 3회 평균으로 해요.`,
					`This experiment has ${seeds} seed(s). Use the mean of 3 seeds for important comparisons.`,
				)}
			</Alert>
		)
		: null;
}

function testLock({ data, experiment, evalset }: ViewProps, mine: ModelVersion[]): TestLockProps
{
	const { rulebook } = experiment;
	const open = (model: ModelVersion): Promise<unknown> =>
		openTest(experiment.evalset, { model: model.path, model_version: model.id, rulebook });
	return {
		opened: evalset?.test_access.length ?? 0,
		test: pair(data.scores, experiment, mine, 'test').mine,
		models: (evalset?.info.test?.clips ?? 0) > 0 ? mine.length : 0,
		onOpen: () => data.run(() => Promise.all(mine.map(open))),
	};
}

/** 빠진 채점(원본 · 시드 모델 × dev · 일반 · 긴 파일)을 한 번에 줄 세우는 버튼이에요. */
function MissingButton(props: StatusProps & ViewProps): ReactElement | null
{
	const { data, experiment, evalset, mine } = props;
	const splits = evalset ? openSplits(evalset.info) : [];
	const missing = missingEvaluations(data.scores, experiment, mine, splits);
	if (missing.length === 0 || data.pending.length > 0)
	{
		return null;
	}
	const queue = (): void => data.run(() => Promise.all(missing.map(queueEvaluation)));
	return (
		<Button variant="primary" onClick={queue}>
			{t(`빠진 채점 ${missing.length}개 줄 세우기`, `Queue ${missing.length} missing scores`)}
		</Button>
	);
}

/** 첫 시드 모델과 원본의 dev 문장별 비교예요. 다시 채점하면 둘 다 클립별 기록을 남겨요. */
function Sentences({ data, experiment, mine }: StatusProps): ReactElement
{
	const own = data.scores.filter((score) => score.evalset === experiment.evalset);
	const root = mine[0];
	const { base_model: baseModel } = experiment.config;
	const common = { evalset: experiment.evalset, rulebook: experiment.rulebook, split: 'dev' as const };
	const rescore = (): void => data.run(() => Promise.all([
		queueEvaluation({ model: baseModel, ...common }),
		...(root ? [queueEvaluation({ model: root.path, model_version: root.id, ...common })] : []),
	]));
	return (
		<SentenceCard
			base={candidateScore(own, baseModel, experiment.evalset)}
			mine={root && devScore(own, root)}
			onRescore={rescore}
			busy={data.pending.length > 0}
		/>
	);
}

/** 실험 하나의 평가 화면이에요. */
function EvaluationView(props: ViewProps): ReactElement
{
	const { data, experiment } = props;
	const mine = seedModels(data.models, experiment.id);
	const own = data.scores.filter((score) => score.evalset === experiment.evalset);
	const convert = (model: ModelVersion): void =>
		data.run(() => convertModel(model.id, experiment));
	const root = mine[0];
	return (
		<>
			<VerdictBanner
				summary={summarize(pair(data.scores, experiment, mine, 'dev'))}
				action={<MissingButton {...props} mine={mine} />}
			/>
			<Status data={data} experiment={experiment} mine={mine} />
			<EvalJobs data={data} experiment={experiment} />
			<TrustCard checks={trustChecks(data, experiment, mine)} lock={testLock(props, mine)} />
			<EnvBars
				rows={envRows(data, experiment, mine)}
				baseName={experiment.config.base_model}
			/>
			{root && (
				<DeployCard
					root={root}
					models={data.models}
					scores={own}
					onMerge={(model) => data.run(() => mergeModel(model.id))}
					onConvert={convert}
				/>
			)}
			<Sentences data={data} experiment={experiment} mine={mine} />
		</>
	);
}

/** 8단계 평가: 원본과 내 모델을 dev 로 비교하고, 믿을 만한지 · 배포 형식에서도 그대로인지 봐요. */
export function EvaluatePage({ experimentId }: { experimentId: number | null }): ReactElement
{
	const data = useEvalData();
	const { experiments } = data;
	const experiment = experiments.find((item) => item.id === experimentId) ?? experiments[0];
	const evalset = useEvalset(experiment?.evalset, data.scores);
	const picker = experiment && (
		<ExperimentPicker experiments={experiments} chosen={experiment.id} />
	);
	const empty = data.loaded
		? t('아직 실험이 없어요. 7단계에서 학습하면 여기서 채점해요.', 'No experiments yet. Train in step 7 and score here.')
		: t('불러오는 중…', 'Loading…');
	return (
		<div className="evaluate-page">
			<PageHeader step={8} title={t('평가', 'Evaluate')} aside={picker}>{lead(experiment, evalset)}</PageHeader>
			{data.error && <Alert>{data.error}</Alert>}
			{experiment
				? (
					<EvaluationView
						key={experiment.id}
						data={data}
						experiment={experiment}
						evalset={evalset}
					/>
				)
				: <Card><p className="muted">{empty}</p></Card>}
			<EvalNotes />
		</div>
	);
}
