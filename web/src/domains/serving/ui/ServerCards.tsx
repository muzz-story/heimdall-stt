import { type FormEvent, type ReactElement, useEffect, useState } from 'react';

import { errorText } from '@/shared/api/http';
import { Alert, Badge, Button, Card, Checkbox, CodeBlock, type Tone } from '@/shared/ui';

import { addTerm, deleteTerm, fetchTerms } from '../api/servingApi';
import type { Server } from '../hooks/useServer';
import type { ServerState } from '../model/types';

const STATE: Record<ServerState, [string, Tone]> = {
	stopped: ['꺼짐', 'neutral'],
	starting: ['뜨는 중', 'primary'],
	running: ['켜짐', 'success'],
	failed: ['멈춤', 'warning'],
};

interface DiarizeProps
{
	server: Server;
	diarize: boolean;
	onChange: (on: boolean) => void;
}

/** 화자 분리 스위치예요. 서버가 화자 분리 없이 떠 있으면 다시 띄우라고 알려요. */
export function DiarizeCard({ server, diarize, onChange }: DiarizeProps): ReactElement
{
	const missing = diarize && server.status?.state === 'running' && server.status.diarize === false;
	return (
		<Card title="화자 분리" aside={<Badge tone="neutral">pyannote community-1</Badge>}>
			<p className="muted">누가 말했는지 구간마다 표시해요. 서버를 띄울 때 같이 올려서, 처음엔 몇십 초 더 걸려요.</p>
			<Checkbox label="화자 분리 켜기" checked={diarize} onChange={(event) => onChange(event.target.checked)} />
			{missing && <Alert tone="info">지금 서버는 화자 분리 없이 떠 있어요. 끄고 다시 시작하면 같이 올려요.</Alert>}
			<p className="muted">
				허깅페이스 토큰이 있어야 해요. <a href="#/settings">설정에서 넣어요</a>. 가중치는 CC-BY-4.0 이라 공개할 때 출처를 적어요.
			</p>
		</Card>
	);
}

function curl(url: string, diarize: boolean, terms: readonly string[]): string
{
	const lines = ['curl -F "file=@meeting.wav"'];
	if (diarize)
	{
		lines.push('  -F "diarize=true"');
	}
	if (terms.length > 0)
	{
		lines.push(`  -F "hotwords=${terms.join(' ')}"`);
	}
	lines.push(`  ${url}/v1/transcribe`);
	return lines.join(' \\\n');
}

/** 상태 배지 + 켜기 · 끄기 버튼이에요. 직접 띄운 서버는 끌 수 없어요. */
function ServerControl({ server, diarize }: { server: Server; diarize: boolean }): ReactElement
{
	const { status, busy } = server;
	const state = status?.state ?? 'stopped';
	const [label, tone] = STATE[state];
	const on = state === 'running' || state === 'starting';
	return (
		<>
			<Badge tone={tone}>{label}</Badge>
			{on
				? <Button variant="danger" onClick={server.stop} disabled={busy || !status?.managed}>서버 끄기</Button>
				: <Button variant="primary" onClick={() => server.start(diarize)} disabled={busy || !status}>서버 시작</Button>}
		</>
	);
}

interface ServerCardProps
{
	server: Server;
	diarize: boolean;
	terms: readonly string[];
}

/** API 서버(heimdall-serve) 켜기 · 끄기와 부르는 법이에요. */
export function ServerCard({ server, diarize, terms }: ServerCardProps): ReactElement
{
	const status = server.status;
	const outside = status?.managed === false && status.state === 'running';
	return (
		<Card title="API 서버" aside={<ServerControl server={server} diarize={diarize} />}>
			<p className="muted">
				데이터 폴더 <span className="mono">models/</span> 의 변환한 모델(CT2)을 다 올려요. 이 PC 에서만 열려요.
				{outside && ' 직접 띄운 서버라 여기서 끌 수 없어요.'}
			</p>
			{status?.error && <Alert>{status.error}</Alert>}
			{server.error && <Alert>{server.error}</Alert>}
			<CodeBlock>{curl(status?.url ?? 'http://127.0.0.1:8500', diarize, terms)}</CodeBlock>
		</Card>
	);
}

interface TermCardProps
{
	terms: readonly string[];
	onChange: (next: string[]) => void;
}

/** 용어 사전이에요. 바로 테스트 때 hotwords 로 넘겨요. */
export function TermCard({ terms, onChange }: TermCardProps): ReactElement
{
	const [term, setTerm] = useState('');
	const [error, setError] = useState('');
	useEffect(() =>
	{
		fetchTerms().then(onChange).catch((reason: unknown) => setError(errorText(reason)));
	}, [onChange]);
	const run = (action: Promise<string[]>): void =>
	{
		setError('');
		action.then(onChange).catch((reason: unknown) => setError(errorText(reason)));
	};
	const submit = (event: FormEvent): void =>
	{
		event.preventDefault();
		run(addTerm(term));
		setTerm('');
	};
	return (
		<Card title="용어 사전" aside={<Badge tone="success">학습 없이 적용</Badge>}>
			<p className="muted">자주 틀리는 이름 · 용어를 넣으면 받아쓸 때 그쪽으로 기울여요.</p>
			{terms.length > 0 && (
				<ul className="test-page__terms" aria-label="넣은 용어">
					{terms.map((item) => (
						<li key={item} className="test-page__term">
							{item}
							<button type="button" aria-label={`${item} 빼기`} onClick={() => run(deleteTerm(item))}>
								<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
									<path d="M6 6l12 12M18 6L6 18" />
								</svg>
							</button>
						</li>
					))}
				</ul>
			)}
			<form className="test-page__term-form" onSubmit={submit}>
				<label htmlFor="term" className="sr-only">용어 추가</label>
				<input id="term" type="text" placeholder="용어 추가" maxLength={50} value={term} onChange={(e) => setTerm(e.target.value)} />
				<Button type="submit" disabled={!term.trim()}>추가</Button>
			</form>
			{error && <Alert>{error}</Alert>}
		</Card>
	);
}
