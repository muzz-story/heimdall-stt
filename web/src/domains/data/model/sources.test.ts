import { describe, expect, it } from 'vitest';

import {
	hoursText,
	type ImportJob,
	importName,
	importText,
	planLines,
	progressText,
	type Source,
	sourceRows,
	sourcesOf,
} from './sources';

const SOURCE: Source = {
	kind: 'own', license: '본인', upload: true, publish: 'exclude', files: 2, seconds: 5400, clips: 30,
};

function job(kind: string, input: Record<string, unknown>, result: ImportJob['result'] = null): ImportJob
{
	const status = result ? 'done' : 'running';
	const empty = { progress: null, started: null, error: null, created_by: null };
	return { id: 1, kind, status, input, result, ...empty };
}

describe('hub import plan', () =>
{
	const GB = 1e9;
	const plan = {
		files: 592, total_bytes: 265 * GB, chosen: 2, already: 1,
		download_bytes: 0.45 * GB, need_bytes: 1.8 * GB,
		free_bytes: 900 * GB, reserve_bytes: 10 * GB,
	};

	it('shows the whole split, what will be fetched and the disk it needs', () =>
	{
		expect(planLines(plan)).toEqual({
			enough: true,
			lines: [
				'split 전체: parquet 592개 · 265GB',
				'가져올 것: 앞에서 2개 (이미 받은 1개는 건너뛰어요) · 새로 받기 450MB → 디스크 약 1.8GB 필요 · 남은 공간 900GB',
			],
		});
		const all = planLines({ ...plan, chosen: 592, already: 0 });
		expect(all.lines[1]).toMatch(/^가져올 것: 전부 592개 ·/);
		expect(planLines({ ...plan, free_bytes: 11 * GB }).enough).toBe(false);
	});
});

describe('job progress line', () =>
{
	it('shows count, percent and a finish estimate from the pace so far', () =>
	{
		const now = new Date('2026-12-01T10:00:00');
		const started = '2026-12-01T09:00:00';
		expect(progressText({ step: 0, of: 592 }, started, now)).toBe('0 / 592 · 0% · 첫 파일을 처리하는 중');
		expect(progressText({ step: 12, of: 592 }, started, now)).toBe(
			'12 / 592 · 2% · 예상 완료 오전 10:20 · 약 48시간 20분 남음',
		);
		expect(progressText({ step: 3, of: 4 }, null, now)).toBe('3 / 4 · 75%');
		expect(progressText({ step: 4, of: 4 }, started, now)).toBe('4 / 4 · 100%');
	});
});

describe('data sources', () =>
{
	it('lists sources by id and splits own recordings from folders', () =>
	{
		const rows = sourceRows({ zeroth: { ...SOURCE, kind: 'public' }, 'own-rec': SOURCE });
		expect(rows.map((row) => row.id)).toEqual(['own-rec', 'zeroth']);
		expect(sourcesOf(rows, true).map((row) => row.id)).toEqual(['own-rec']);
		expect(sourcesOf(rows, false).map((row) => row.id)).toEqual(['zeroth']);
	});

	it('writes hours and minutes', () =>
	{
		expect(hoursText(5400)).toBe('1.5시간');
		expect(hoursText(150)).toBe('3분');
	});

	it('names imports and writes their result', () =>
	{
		const upload = job('import', { source: 'own-rec', folder: '/d/uploads/ab' }, { imported: 2, skipped: 1, clips: 9 });
		expect(importName(upload)).toBe('own-rec · 올린 파일');
		expect(importText(upload)).toBe('녹음 2개 가져옴 · 이미 있던 1개 건너뜀 · 클립 9개');
		const hub = job('import_hf', { source: 'zeroth', repo: 'kresnik/zeroth_korean', split: 'test' });
		expect(importName(hub)).toBe('zeroth · kresnik/zeroth_korean (test)');
		expect(importText(hub)).toBe('');
	});
});
