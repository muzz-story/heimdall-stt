import './EnvPage.css';

import type { ReactElement } from 'react';

import { Badge, Card, CodeBlock, DataTable, PageHeader, type Tone } from '@/shared/ui';

import { checklist, type MethodFit, methodRows } from '../model/checks';
import type { Env } from '../model/types';
import { EnvNotes } from './EnvNotes';

const FIT: Record<MethodFit, [string, Tone]> = {
	now: ['이 PC 에서 돼요', 'success'],
	tight: ['빠듯해요 · 다른 프로그램 VRAM 을 비우면', 'warning'],
	cloud: ['클라우드 GPU', 'neutral'],
};

/** 16kHz · 16비트 · 모노 wav 100시간 크기예요 (32KB/초). */
const HOURS_100_GB = 11.5;

function Summary({ env }: { env: Env }): ReactElement
{
	const gpu = env.gpus[0];
	const items: [string, string, string][] = [
		['GPU', gpu?.name ?? '찾지 못했어요', gpu ? `VRAM ${gpu.vram_gb}GB · 지금 빈 양 ${gpu.free_gb}GB` : 'nvidia-smi 확인'],
		['드라이버', gpu?.driver ?? '-', gpu ? '드라이버 정상' : '설치 필요'],
		['실행 환경', env.wsl ? 'WSL2' : '리눅스', `Python ${env.python}`],
		['저장 공간', `${env.disk_free_gb}GB 남음`, `음성 100시간 ≈ ${HOURS_100_GB}GB (wav 기준)`],
	];
	return (
		<div className="env-page__summary">
			{items.map(([label, value, note]) => (
				<Card key={label} title={label}>
					<p className="env-page__value">{value}</p>
					<p className="muted">{note}</p>
				</Card>
			))}
		</div>
	);
}

function Methods({ env }: { env: Env }): ReactElement
{
	return (
		<Card title="이 PC 에 맞는 학습 방법">
			<p className="muted">빈 VRAM 기준으로 자동 판정해요. 위에서부터 차례로 해보는 걸 추천해요.</p>
			<DataTable label="학습 방법">
				<thead>
					<tr><th>방법</th><th>하는 일</th><th className="data-table__num">필요 VRAM</th><th>판정</th></tr>
				</thead>
				<tbody>
					{methodRows(env).map((row) => (
						<tr key={row.key}>
							<td><b>{row.name}</b></td>
							<td>{row.what}</td>
							<td className="data-table__num">{row.need_gb}GB</td>
							<td><Badge tone={FIT[row.fit][1]}>{FIT[row.fit][0]}</Badge></td>
						</tr>
					))}
				</tbody>
			</DataTable>
		</Card>
	);
}

function Checklist({ env }: { env: Env }): ReactElement
{
	const items = checklist(env);
	const packages = items[2]?.done === false;
	return (
		<Card title="준비 체크리스트">
			<ol className="env-page__checks">
				{items.map((item) => (
					<li key={item.label}>
						<Badge tone={item.done ? 'success' : item.done === null ? 'neutral' : 'warning'}>
							{item.done ? '완료' : item.done === null ? '선택' : '설치 필요'}
						</Badge>
						<span><b>{item.label}</b> <span className="muted">· {item.detail}</span></span>
					</li>
				))}
			</ol>
			{packages && (
				<>
					<p className="muted">WSL 의 저장소 폴더에서 아래 명령으로 학습 패키지를 설치해요.</p>
					<CodeBlock>make setup</CodeBlock>
				</>
			)}
		</Card>
	);
}

/** 1단계 환경 점검: GPU · 드라이버 · 실행 환경 · 저장 공간과 이 PC 로 할 수 있는 학습 방법이에요. */
export function EnvPage({ env }: { env: Env | null }): ReactElement
{
	return (
		<div className="env-page">
			<PageHeader step={1} title="환경 점검">
				내 PC 로 어디까지 학습할 수 있는지 먼저 확인해요. 스튜디오가 읽은 값으로 자동 판정해요.
			</PageHeader>
			{env
				? (
					<>
						<Summary env={env} />
						<div className="env-page__columns">
							<Methods env={env} />
							<Checklist env={env} />
						</div>
					</>
				)
				: <p className="muted">환경을 읽는 중…</p>}
			<EnvNotes />
			<a className="env-page__next" href="#/import">데이터 가져오기로 이동 →</a>
		</div>
	);
}
