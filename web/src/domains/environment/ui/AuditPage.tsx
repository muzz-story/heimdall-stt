import './AuditPage.css';

import { type ReactElement, useState } from 'react';

import { Alert, Badge, Button, Card, Checkbox, DataTable, Field, PageHeader, TechNote, TechNoteGrid } from '@/shared/ui';

import { useAudit } from '../hooks/useAudit';
import { useAuth } from '../hooks/useAuth';
import { actionLabel, type AuditRow, detailText } from '../model/audit';
import { canAdmin } from '../model/auth';

function when(at: string): string
{
	return new Date(at).toLocaleString('ko-KR', { dateStyle: 'short', timeStyle: 'medium' });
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
			<td><Badge tone={ok ? 'success' : 'warning'}>{ok ? '성공' : `실패 ${row.status}`}</Badge></td>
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
		<Card title="바꾼 일" aside={<Button size="sm" onClick={audit.reload}>새로 고침</Button>}>
			<div className="audit-page__filters">
				<Field label="사람" inline>
					<input value={actor} placeholder="아이디 (비우면 모두)" onChange={(event) => setActor(event.target.value)} />
				</Field>
				<Checkbox label="실패만" checked={failed} onChange={(event) => setFailed(event.target.checked)} />
			</div>
			{audit.error && <Alert>{audit.error}</Alert>}
			<DataTable label="감사 기록">
				<thead>
					<tr>
						<th>시각</th>
						<th>누가</th>
						<th>한 일</th>
						<th>대상</th>
						<th>결과</th>
						<th>접속 주소</th>
						<th>자세히</th>
					</tr>
				</thead>
				<tbody>
					{audit.rows.map((row) => <AuditLine key={row.id} row={row} />)}
				</tbody>
			</DataTable>
			{audit.rows.length === 0 && !audit.error && <p className="muted">아직 남은 기록이 없어요.</p>}
			{audit.more && <Button onClick={audit.loadMore}>더 보기</Button>}
		</Card>
	);
}

/** 시스템 기록: 누가 · 언제 · 어디서 무엇을 바꿨는지 (감사 기록). 관리자만 봐요. */
export function AuditPage(): ReactElement
{
	const auth = useAuth();
	return (
		<div className="audit-page">
			<PageHeader step="시스템" title="시스템 기록">
				누가 · 언제 · 어디서 무엇을 바꿨는지 자동으로 남아요. 90일이 지나면 지워져요.
			</PageHeader>
			{auth && !canAdmin(auth) && <Alert tone="info">시스템 기록은 관리자만 봐요.</Alert>}
			{canAdmin(auth) && <AuditTable />}
			<TechNoteGrid>
				<TechNote title="무엇을 남겨?">
					<p>
						로그인 · 로그아웃, 계정 · 역할 · 비밀번호, 키 · 도우미 설정, 작업 · 실험 · 평가셋 · 서빙처럼
						무언가를 바꾸는 요청마다 한 줄씩 남겨요. 실패한 요청(틀린 비밀번호 등)도 남아요.
					</p>
					<p>요청 내용(비밀번호 · 키 값)은 남기지 않아요. 대상 이름과 결과만 남아요.</p>
				</TechNote>
				<TechNote title="운영 로그는 어디에?">
					<p>
						API 요청 · 오류 · 워커가 돌린 작업은 데이터 폴더의 <span className="mono">logs/api.log</span> ·
						<span className="mono"> logs/worker-gpu.log</span> 에 날짜별로 남고, 90일이 지나면 지워져요.
						서비스로 띄웠으면 <span className="mono">journalctl -u heimdall-api</span> 로도 봐요.
					</p>
					<p>작업 하나의 자세한 출력은 <span className="mono">logs/jobs/&lt;번호&gt;.log</span> 예요.</p>
				</TechNote>
			</TechNoteGrid>
		</div>
	);
}
