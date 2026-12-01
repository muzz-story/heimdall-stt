import { describe, expect, it } from 'vitest';

import { DEFAULT_BASE, draftChanges, initialDraft } from './draft';
import type { ExperimentRecord } from './types';

const PARENT: ExperimentRecord = {
	id: 1,
	config: { base_model: 'openai/whisper-tiny', method: 'full', epochs: 0.3, batch_size: 8 },
	dataset: 'data-v2',
	evalset: 'eval-v2',
	rulebook: 'v1',
	seeds: [1],
};
const SOURCES = {
	experiments: [PARENT],
	datasets: [{ id: 'data-v2', info: { evalset: 'eval-v2', clips: 10, hours: 1 } }],
	rulebooks: ['v1', 'v2'],
};

describe('draft', () =>
{
	it('copies the parent experiment so nothing has changed yet', () =>
	{
		const draft = initialDraft('1', SOURCES);
		expect([draft.base, draft.parent, draft.settings.epochs]).toEqual(['openai/whisper-tiny', 1, 0.3]);
		expect(draftChanges(draft, SOURCES.experiments)).toEqual([]);
	});

	it('starts from a model picked in step 6 and counts it as one change', () =>
	{
		const draft = initialDraft('openai/whisper-small', SOURCES);
		expect(draft.base).toBe('openai/whisper-small');
		expect(draftChanges(draft, SOURCES.experiments)).toEqual(['base_model']);
	});

	it('uses defaults and the newest rulebook when there is no experiment yet', () =>
	{
		const draft = initialDraft('', { ...SOURCES, experiments: [] });
		expect([draft.base, draft.parent, draft.rulebook]).toEqual([DEFAULT_BASE, null, 'v2']);
		expect(draft.settings.method).toBe('lora');
	});
});
