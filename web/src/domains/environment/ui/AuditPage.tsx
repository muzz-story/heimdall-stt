import './AuditPage.css';

import { type ReactElement, useState } from 'react';

import { locale, t } from '@/shared/i18n';
import { Alert, Badge, Button, Card, Checkbox, DataTable, Field, PageHeader, TechNote, TechNoteGrid } from '@/shared/ui';

import { useAudit } from '../hooks/useAudit';
import { useAuth } from '../hooks/useAuth';
import { actionLabel, type AuditRow, detailText } from '../model/audit';
import { canAdmin } from '../model/auth';

function when(at: string): string
{
	return new Date(at).toLocaleString(locale, { dateStyle: 'short', timeStyle: 'medium' });
}

/** 감사 기록 한 줄이에요. */
function AuditLine({ row }: { row: AuditRow }): ReactElement
{
	const ok = row.status < 400;
	return (
		<tr>
			<td className="audit-page__when">{when(row.at)}</td>
			<td className="mono">{row.actor ?? '—'}</td>
			<td title={row.action}>{actionLabel(row.action)}</td>
			<td className="mono">{row.target || '—'}</td>
			<td><Badge tone={ok ? 'success' : 'warning'}>{ok ? t('성공', 'OK') : t(`실패 ${row.status}`, `Failed ${row.status}`)}</Badge></td>
			<td className="mono">{row.ip || '—'}</td>
			<td className="audit-page__detail">{detailText(row.detail) || '—'}</td>
		</tr>
	);
}

/** 기록 표 · 거르기 · 더 보기예요 (관리자만). */
function AuditTable(): ReactElement
{
	const [actor, setActor] = useState('');
	const [failed, setFailed] = useState(false);
	const audit = useAudit(actor, failed);
	return (
		<Card
			title={t('바꾼 일', 'Changes')}
			aside={<Button size="sm" onClick={audit.reload}>{t('새로 고침', 'Refresh')}</Button>}
		>
			<div className="audit-page__filters">
				<Field label={t('사람', 'Person')} inline>
					<input
						value={actor}
						placeholder={t('아이디 (비우면 모두)', 'Name (empty for everyone)')}
						onChange={(event) => setActor(event.target.value)}
					/>
				</Field>
				<Checkbox
					label={t('실패만', 'Failures only')}
					checked={failed}
					onChange={(event) => setFailed(event.target.checked)}
				/>
			</div>
			{audit.error && <Alert>{audit.error}</Alert>}
			<DataTable label={t('감사 기록', 'Audit log')}>
				<thead>
					<tr>
						<th>{t('시각', 'Time')}</th>
						<th>{t('누가', 'Who')}</th>
						<th>{t('한 일', 'Action')}</th>
						<th>{t('대상', 'Target')}</th>
						<th>{t('결과', 'Result')}</th>
						<th>{t('접속 주소', 'Address')}</th>
						<th>{t('자세히', 'Details')}</th>
					</tr>
				</thead>
				<tbody>
					{audit.rows.map((row) => <AuditLine key={row.id} row={row} />)}
				</tbody>
			</DataTable>
			{audit.rows.length === 0 && !audit.error && <p className="muted">{t('아직 남은 기록이 없어요.', 'Nothing logged yet.')}</p>}
			{audit.more && <Button onClick={audit.loadMore}>{t('더 보기', 'More')}</Button>}
		</Card>
	);
}

/** 시스템 기록: 누가 · 언제 · 어디서 무엇을 바꿨는지 (감사 기록). 관리자만 봐요. */
export function AuditPage(): ReactElement
{
	const auth = useAuth();
	return (
		<div className="audit-page">
			<PageHeader step={t('시스템', 'System')} title={t('시스템 기록', 'System log')}>
				{t(
					'누가 · 언제 · 어디서 무엇을 바꿨는지 자동으로 남아요. 90일이 지나면 지워져요.',
					'Who changed what, when and from where is recorded automatically. Entries are deleted after 90 days.',
				)}
			</PageHeader>
			{auth && !canAdmin(auth) && <Alert tone="info">{t('시스템 기록은 관리자만 봐요.', 'Only admins see the system log.')}</Alert>}
			{canAdmin(auth) && <AuditTable />}
			<TechNoteGrid>
				<TechNote title={t('무엇을 남겨?', 'What is recorded?')}>
					<p>
						{t(
							'로그인 · 로그아웃, 계정 · 역할 · 비밀번호, 키 · 도우미 설정, 작업 · 실험 · 평가셋 · 서빙처럼 무언가를 바꾸는 요청마다 한 줄씩 남겨요. 실패한 요청(틀린 비밀번호 등)도 남아요.',
							'One line for every request that changes something: sign-in and sign-out, accounts, roles and passwords, keys and assistant settings, jobs, experiments, eval sets and serving. Failed requests (wrong passwords and so on) are recorded too.',
						)}
					</p>
					<p>
						{t(
							'요청 내용(비밀번호 · 키 값)은 남기지 않아요. 대상 이름과 결과만 남아요.',
							'Request bodies (passwords, key values) are never kept. Only the target name and the result.',
						)}
					</p>
				</TechNote>
				<TechNote title={t('운영 로그는 어디에?', 'Where is the operations log?')}>
					{t(
						<p>
							API 요청 · 오류 · 워커가 돌린 작업은 데이터 폴더의 <span className="mono">logs/api.log</span> ·
							<span className="mono"> logs/worker-gpu.log</span> 에 날짜별로 남고, 90일이 지나면 지워져요.
							서비스로 띄웠으면 <span className="mono">journalctl -u heimdall-api</span> 로도 봐요.
						</p>,
						<p>
							API requests, errors and jobs run by workers go to <span className="mono">logs/api.log</span> and
							<span className="mono"> logs/worker-gpu.log</span> in the data folder, one file per day, deleted
							after 90 days. If it runs as a service, <span className="mono">journalctl -u heimdall-api</span>
							{' '}shows them too.
						</p>,
					)}
					{t(
						<p>작업 하나의 자세한 출력은 <span className="mono">logs/jobs/&lt;번호&gt;.log</span> 예요.</p>,
						<p>The full output of one job is in <span className="mono">logs/jobs/&lt;number&gt;.log</span>.</p>,
					)}
				</TechNote>
			</TechNoteGrid>
		</div>
	);
}
