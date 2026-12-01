import { type ReactElement, useCallback, useEffect, useState } from 'react';

import { errorText } from '@/shared/api/http';
import { Alert, Button, Card, Field } from '@/shared/ui';

import { fetchReset, resetAll } from '../api/settingsApi';
import type { ResetPreview } from '../model/types';

const CONFIRM = '초기화';

const TABLE_LABELS: Record<string, string> = {
	source: '출처',
	audio_file: '원본 녹음',
	clip: '클립',
	clip_edit: '전사 고친 이력',
	experiment: '실험',
	run: '학습 run',
	model_version: '모델 버전',
	job: '작업',
	score: '점수',
	eval_clip: '클립별 채점',
	audit_log: '감사 기록',
};

const KEPT = '계정 · 로그인, 도우미 설정, 외부 서비스 키 · 로그인 토큰 · 인증서, 전사 규칙서, 용어 사전';

function rowsText(rows: Record<string, number>): string
{
	return Object.entries(rows)
		.map(([table, count]) => `${TABLE_LABELS[table] ?? table} ${count.toLocaleString('ko-KR')}`)
		.join(' · ');
}

/** 지워지는 것 · 남는 것이에요. */
function ResetSummary({ preview }: { preview: ResetPreview | null }): ReactElement
{
	return (
		<dl className="settings-page__compare">
			<div>
				<dt>지워져요</dt>
				<dd>
					{preview ? rowsText(preview.rows) : '읽는 중'}
					<br />
					데이터 폴더: <span className="mono">{preview?.folders.join(', ') || '없음'}</span> · 로그 파일은 비워요
				</dd>
			</div>
			<div>
				<dt>남아요</dt>
				<dd>{KEPT}</dd>
			</div>
		</dl>
	);
}

/** 처음부터 다시 (관리자만): 데이터 · 기록 · 로그를 모두 지우고 설정만 남겨요. "초기화" 를 적어야 눌려요. */
export function ResetCard(): ReactElement
{
	const [preview, setPreview] = useState<ResetPreview | null>(null);
	const [confirm, setConfirm] = useState('');
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState('');
	const [done, setDone] = useState('');
	const reload = useCallback((): void =>
	{
		fetchReset().then(setPreview).catch((reason: unknown) => setError(errorText(reason)));
	}, []);
	useEffect(reload, [reload]);
	const run = (): void =>
	{
		setBusy(true);
		setError('');
		resetAll(confirm)
			.then((result) =>
			{
				setDone(`지웠어요: ${rowsText(result.rows)} · 폴더 ${result.folders.join(', ') || '없음'}`);
				setConfirm('');
				reload();
			})
			.catch((reason: unknown) => setError(errorText(reason)))
			.finally(() => setBusy(false));
	};
	return (
		<Card title="처음부터 다시">
			<ResetSummary preview={preview} />
			{preview?.blocked && <Alert tone="info">{preview.blocked}</Alert>}
			{error && <Alert>{error}</Alert>}
			{done && <Alert tone="info">{done}</Alert>}
			<div className="settings-page__form">
				<Field label={`확인: "${CONFIRM}" 라고 적어요`}>
					<input autoComplete="off" value={confirm} onChange={(event) => setConfirm(event.target.value)} />
				</Field>
				<Button
					variant="danger"
					disabled={busy || confirm.trim() !== CONFIRM || Boolean(preview?.blocked)}
					onClick={run}
				>
					{busy ? '지우는 중' : '모두 지우기'}
				</Button>
			</div>
			{/* 도움말을 Field 안에 두면 칸이 길어져 버튼이 입력칸과 어긋나요 */}
			<p className="muted settings-page__warning">되돌릴 수 없어요. 원본 녹음 파일도 지워져요.</p>
		</Card>
	);
}
