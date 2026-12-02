// 데이터 가져오기(2단계) 도메인의 모양과 규칙이에요. 이름은 API 응답 그대로 써요.

import { t } from '@/shared/i18n';
import { formatBytes, formatEta } from '@/shared/lib/format';
import type { JobStatus } from '@/shared/ui';

export type SourceKind = 'own' | 'aihub' | 'public' | 'tts';

/** 출처 장부 한 줄과 가져온 양이에요 (`GET /api/sources`). */
export interface Source
{
	kind: SourceKind;
	license: string;
	/** 클라우드 학습 패키지에 넣어도 되는지. */
	upload: boolean;
	/** 공개할 때 처리. */
	publish: 'include' | 'exclude';
	files: number;
	seconds: number;
	clips: number;
}

export interface SourceRow extends Source
{
	id: string;
}

export type { JobStatus };

/** 가져오기 · 전처리 · 평가셋 작업이에요 (import · import_hf · draft · evalset · dataset). */
export interface ImportJob
{
	id: number;
	kind: string;
	status: JobStatus;
	input: Record<string, unknown>;
	/** 가져오기: imported · skipped · clips, AI 초안: audio · clips. */
	result: Record<string, number> | null;
	/** 진행률: step 은 끝낸 수 (가져오기는 파일, AI 초안은 녹음 단위). */
	progress: { step: number; of: number } | null;
	/** 워커가 꺼내 시작한 시각 (ISO). 대기 중이면 null. */
	started: string | null;
	error: string | null;
	/** 시작한 사람 이름 (계정 없는 모드면 null, 스크립트 토큰이면 'token'). */
	created_by: string | null;
}

export const KIND_LABELS: Record<SourceKind, string> = {
	own: t('직접 녹음', 'Own recording'),
	aihub: 'AI Hub',
	public: t('공개 데이터', 'Public data'),
	tts: t('TTS 합성', 'TTS synthesis'),
};

/** 출처 장부를 id 순서 줄로 바꿔요. */
export function sourceRows(sources: Record<string, Source>): SourceRow[]
{
	return Object.entries(sources)
		.map(([id, source]) => ({ id, ...source }))
		.sort((a, b) => a.id.localeCompare(b.id));
}

/** 분량을 "1.2시간" · "35분" 으로 써요. */
export function hoursText(seconds: number): string
{
	if (seconds >= 3600)
	{
		return t(`${(seconds / 3600).toFixed(1)}시간`, `${(seconds / 3600).toFixed(1)} h`);
	}
	return t(`${Math.round(seconds / 60)}분`, `${Math.round(seconds / 60)} min`);
}

/** 이 종류의 출처만이에요. 직접 녹음 칸은 own, 폴더 칸은 own 이 아닌 것을 골라요. */
export function sourcesOf(rows: readonly SourceRow[], own: boolean): SourceRow[]
{
	return rows.filter((row) => (row.kind === 'own') === own);
}

/** 가져오기 결과 한 줄이에요. */
export function importText(job: ImportJob): string
{
	const r = job.result;
	if (job.status !== 'done' || !r)
	{
		return '';
	}
	return t(
		`녹음 ${r.imported ?? 0}개 가져옴 · 이미 있던 ${r.skipped ?? 0}개 건너뜀 · 클립 ${r.clips ?? 0}개`,
		`${r.imported ?? 0} recordings imported · ${r.skipped ?? 0} already there skipped · ${r.clips ?? 0} clips`,
	);
}

/**
 * 진행 중 작업의 한 줄이에요: "12 / 592 · 2% · 예상 완료 오후 3:40 · 약 9시간 남음".
 * 하나라도 끝나야 지금까지 걸린 시간으로 남은 시간을 어림해요.
 * @param progress 끝낸 수 · 전체 수.
 * @param started 시작한 시각 (ISO).
 * @param now 지금 (테스트에서 고정해요).
 */
export function progressText(
	progress: { step: number; of: number },
	started: string | null,
	now: Date = new Date(),
): string
{
	const { step, of } = progress;
	const percent = of > 0 ? Math.floor((step / of) * 100) : 0;
	const head = `${String(step)} / ${String(of)} · ${String(percent)}%`;
	const elapsed = started ? (now.getTime() - new Date(started).getTime()) / 1000 : 0;
	if (step <= 0 || step >= of || elapsed <= 0)
	{
		return step <= 0 ? `${head} · ${t('첫 파일을 처리하는 중', 'working on the first file')}` : head;
	}
	return `${head} · ${formatEta((elapsed / step) * (of - step), now)}`;
}

/** 저장소 가져오기 전에 보는 양이에요 (`GET /api/imports/hf/plan`). 크기는 바이트예요. */
export interface HubPlan
{
	/** split 의 parquet 파일 수 · 전체 크기. */
	files: number;
	total_bytes: number;
	/** 고른 파일 수 (앞에서부터) · 그중 이미 받은 수. */
	chosen: number;
	already: number;
	/** 새로 받을 크기 · 디스크에 드는 어림 (받은 parquet + wav 클립). */
	download_bytes: number;
	need_bytes: number;
	free_bytes: number;
	/** 가져온 뒤에도 남겨 둘 여유. */
	reserve_bytes: number;
}

/** 계획을 두 줄로 써요. 어림 + 남겨 둘 여유가 남은 공간보다 크면 enough 가 false 예요. */
export function planLines(plan: HubPlan): { lines: string[]; enough: boolean }
{
	const all = plan.chosen === plan.files;
	const chosen = all
		? t(`전부 ${String(plan.files)}개`, `all ${String(plan.files)}`)
		: t(`앞에서 ${String(plan.chosen)}개`, `the first ${String(plan.chosen)}`);
	const already = plan.already
		? t(` (이미 받은 ${String(plan.already)}개는 건너뛰어요)`, ` (skipping ${String(plan.already)} already downloaded)`)
		: '';
	return {
		enough: plan.need_bytes + plan.reserve_bytes <= plan.free_bytes,
		lines: [
			t(
				`split 전체: parquet ${String(plan.files)}개 · ${formatBytes(plan.total_bytes)}`,
				`Whole split: ${String(plan.files)} parquet files · ${formatBytes(plan.total_bytes)}`,
			),
			t(
				`가져올 것: ${chosen}${already} · 새로 받기 ${formatBytes(plan.download_bytes)}`
					+ ` → 디스크 약 ${formatBytes(plan.need_bytes)} 필요`
					+ ` · 남은 공간 ${formatBytes(plan.free_bytes)}`,
				`To import: ${chosen}${already} · download ${formatBytes(plan.download_bytes)}`
					+ ` → about ${formatBytes(plan.need_bytes)} of disk`
					+ ` · ${formatBytes(plan.free_bytes)} free`,
			),
		],
	};
}

/** 가져오기 작업의 이름이에요: 출처와 폴더 · 저장소. */
export function importName(job: ImportJob): string
{
	const source = String(job.input.source ?? '');
	if (job.kind === 'import_hf')
	{
		return `${source} · ${String(job.input.repo ?? '')} (${String(job.input.split ?? '')})`;
	}
	const folder = String(job.input.folder ?? '');
	return `${source} · ${folder.includes('/uploads/') ? t('올린 파일', 'uploaded files') : folder}`;
}
