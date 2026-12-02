import { type ReactElement, useCallback, useEffect, useState } from 'react';

import { errorText } from '@/shared/api/http';
import { t } from '@/shared/i18n';
import { Alert, Button, Card, Field } from '@/shared/ui';

import { fetchReset, resetAll } from '../api/settingsApi';
import type { ResetPreview } from '../model/types';

// API 는 두 낱말 모두 받아요
const CONFIRM = t('초기화', 'reset');

const TABLE_LABELS: Record<string, string> = {
	source: t('출처', 'sources'),
	audio_file: t('원본 녹음', 'original recordings'),
	clip: t('클립', 'clips'),
	clip_edit: t('전사 고친 이력', 'transcript edits'),
	experiment: t('실험', 'experiments'),
	run: t('학습 run', 'training runs'),
	model_version: t('모델 버전', 'model versions'),
	job: t('작업', 'jobs'),
	score: t('점수', 'scores'),
	eval_clip: t('클립별 채점', 'per-clip scores'),
	audit_log: t('감사 기록', 'audit log'),
};

const KEPT = t(
	'계정 · 로그인, 도우미 설정, 외부 서비스 키 · 로그인 토큰 · 인증서, 전사 규칙서, 용어 사전',
	'accounts and sign-in, assistant settings, service keys, sign-in tokens and certificates, transcription rulebooks, term lists',
);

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
				<dt>{t('지워져요', 'Erased')}</dt>
				<dd>
					{preview ? rowsText(preview.rows) : t('읽는 중', 'Reading')}
					<br />
					{t('데이터 폴더', 'Data folders')}:{' '}
					<span className="mono">{preview?.folders.join(', ') || t('없음', 'none')}</span>
					{t(' · 로그 파일은 비워요', ' · log files are emptied')}
				</dd>
			</div>
			<div>
				<dt>{t('남아요', 'Kept')}</dt>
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
				const folders = result.folders.join(', ') || t('없음', 'none');
				setDone(t(
					`지웠어요: ${rowsText(result.rows)} · 폴더 ${folders}`,
					`Erased: ${rowsText(result.rows)} · folders ${folders}`,
				));
				setConfirm('');
				reload();
			})
			.catch((reason: unknown) => setError(errorText(reason)))
			.finally(() => setBusy(false));
	};
	return (
		<Card title={t('처음부터 다시', 'Start over')}>
			<ResetSummary preview={preview} />
			{preview?.blocked && <Alert tone="info">{preview.blocked}</Alert>}
			{error && <Alert>{error}</Alert>}
			{done && <Alert tone="info">{done}</Alert>}
			<div className="settings-page__form">
				<Field label={t(`확인: "${CONFIRM}" 라고 적어요`, `Confirm: type "${CONFIRM}"`)}>
					<input autoComplete="off" value={confirm} onChange={(event) => setConfirm(event.target.value)} />
				</Field>
				<Button
					variant="danger"
					disabled={busy || confirm.trim() !== CONFIRM || Boolean(preview?.blocked)}
					onClick={run}
				>
					{busy ? t('지우는 중', 'Erasing') : t('모두 지우기', 'Erase everything')}
				</Button>
			</div>
			{/* 도움말을 Field 안에 두면 칸이 길어져 버튼이 입력칸과 어긋나요 */}
			<p className="muted settings-page__warning">
				{t('되돌릴 수 없어요. 원본 녹음 파일도 지워져요.', 'This can\'t be undone. Original recordings are erased too.')}
			</p>
		</Card>
	);
}
