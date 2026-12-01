// 새 실험 초안이에요: 어디서 시작하는지(부모 실험 · 6단계 모델)에 따라 처음 값을 채우고, 부모와 비교해요.

import { changedKeys, defaultSettings, fromConfig, type Settings } from './presets';
import type { DatasetVersion, ExperimentRecord } from './types';

export interface Draft
{
	base: string;
	dataset: string;
	rulebook: string;
	parent: number | null;
	seeds: number[];
	note: string;
	settings: Settings;
}

/** 6단계에서 추천하는 처음 베이스예요. */
export const DEFAULT_BASE = 'openai/whisper-large-v3-turbo';

interface Sources
{
	experiments: readonly ExperimentRecord[];
	datasets: readonly DatasetVersion[];
	rulebooks: readonly string[];
}

/** 시작점이에요: from 이 실험 id 면 그 실험, 아니면 가장 최근 실험이 부모예요. 글자면 베이스 모델이에요. */
function startingPoint(from: string, experiments: readonly ExperimentRecord[]): {
	parent: ExperimentRecord | undefined;
	base: string;
}
{
	const isId = /^\d+$/.test(from);
	const picked = isId ? experiments.find((item) => item.id === Number(from)) : undefined;
	const parent = picked ?? experiments[0];
	const base = from && !isId ? from : parent?.config.base_model;
	return { parent, base: base ?? DEFAULT_BASE };
}

/** 부모가 있으면 부모의 데이터셋 · 규칙서, 없으면 첫 데이터셋 · 가장 새 규칙서예요. */
function versionsOf(
	parent: ExperimentRecord | undefined,
	sources: Sources,
): Pick<Draft, 'dataset' | 'rulebook'>
{
	if (parent)
	{
		return { dataset: parent.dataset, rulebook: parent.rulebook };
	}
	return { dataset: sources.datasets[0]?.id ?? '', rulebook: sources.rulebooks.at(-1) ?? '' };
}

/**
 * 처음 값이에요. from 이 숫자면 그 실험을 부모로 설정을 그대로 가져오고, 글자면 그 베이스 모델로
 * 가장 최근 실험의 설정을 가져와요. 비어 있으면 가장 최근 실험을 부모로 해요.
 */
export function initialDraft(from: string, sources: Sources): Draft
{
	const { parent, base } = startingPoint(from, sources.experiments);
	return {
		base,
		...versionsOf(parent, sources),
		parent: parent ? parent.id : null,
		seeds: [1],
		note: '',
		settings: parent ? fromConfig(parent.config) : defaultSettings(),
	};
}

function comparable(base: string, dataset: string, rulebook: string, settings: Settings): object
{
	return { base_model: base, dataset, rulebook, ...settings };
}

/** 부모 실험과 바꾼 것이에요. 부모가 없으면 빈 목록이에요. */
export function draftChanges(draft: Draft, experiments: readonly ExperimentRecord[]): string[]
{
	const parent = experiments.find((item) => item.id === draft.parent);
	if (!parent)
	{
		return [];
	}
	const before = fromConfig(parent.config);
	return changedKeys(
		comparable(parent.config.base_model, parent.dataset, parent.rulebook, before),
		comparable(draft.base, draft.dataset, draft.rulebook, draft.settings),
	);
}
