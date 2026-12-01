import { describe, expect, it } from 'vitest';

import { actionLabel, detailText } from './audit';

describe('audit', () =>
{
	it('names known actions and keeps unknown ones as they are', () =>
	{
		expect(actionLabel('PUT /api/settings/keys/{name}')).toBe('키 저장');
		expect(actionLabel('POST /api/something/new')).toBe('POST /api/something/new');
	});

	it('shows queued jobs and other notes on one line', () =>
	{
		const detail = { jobs: [{ id: 12, kind: 'draft' }, { id: 13, kind: 'train' }], name: 'kim' };
		expect(detailText(detail)).toBe('job-12 draft, job-13 train · name kim');
		expect(detailText({})).toBe('');
	});
});
