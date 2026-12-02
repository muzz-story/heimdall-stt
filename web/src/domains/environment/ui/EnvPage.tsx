import './EnvPage.css';

import type { ReactElement } from 'react';

import { t } from '@/shared/i18n';
import { Badge, Card, CodeBlock, DataTable, PageHeader, type Tone } from '@/shared/ui';

import { checklist, type MethodFit, methodRows } from '../model/checks';
import type { Env } from '../model/types';
import { EnvNotes } from './EnvNotes';

const FIT: Record<MethodFit, [string, Tone]> = {
	now: [t('이 PC 에서 돼요', 'Works on this PC'), 'success'],
	tight: [t('빠듯해요 · 다른 프로그램 VRAM 을 비우면', 'Tight · free VRAM used by other programs'), 'warning'],
	cloud: [t('클라우드 GPU', 'Cloud GPU'), 'neutral'],
};

/** 16kHz · 16비트 · 모노 wav 100시간 크기예요 (32KB/초). */
const HOURS_100_GB = 11.5;

function Summary({ env }: { env: Env }): ReactElement
{
	const gpu = env.gpus[0];
	const items: [string, string, string][] = [
		[
			'GPU',
			gpu?.name ?? t('찾지 못했어요', 'Not found'),
			gpu
				? t(`VRAM ${gpu.vram_gb}GB · 지금 빈 양 ${gpu.free_gb}GB`, `VRAM ${gpu.vram_gb}GB · ${gpu.free_gb}GB free now`)
				: t('nvidia-smi 확인', 'Check nvidia-smi'),
		],
		[t('드라이버', 'Driver'), gpu?.driver ?? '-', gpu ? t('드라이버 정상', 'Driver OK') : t('설치 필요', 'Needs install')],
		[t('실행 환경', 'Runtime'), env.wsl ? 'WSL2' : 'Linux', `Python ${env.python}`],
		[
			t('저장 공간', 'Storage'),
			t(`${env.disk_free_gb}GB 남음`, `${env.disk_free_gb}GB free`),
			t(`음성 100시간 ≈ ${HOURS_100_GB}GB (wav 기준)`, `100 hours of audio ≈ ${HOURS_100_GB}GB (wav)`),
		],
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
		<Card title={t('이 PC 에 맞는 학습 방법', 'Training methods for this PC')}>
			<p className="muted">
				{t(
					'빈 VRAM 기준으로 자동 판정해요. 위에서부터 차례로 해보는 걸 추천해요.',
					'Judged automatically from free VRAM. Try them from the top down.',
				)}
			</p>
			<DataTable label={t('학습 방법', 'Training methods')}>
				<thead>
					<tr>
						<th>{t('방법', 'Method')}</th>
						<th>{t('하는 일', 'What it trains')}</th>
						<th className="data-table__num">{t('필요 VRAM', 'VRAM needed')}</th>
						<th>{t('판정', 'Verdict')}</th>
					</tr>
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
		<Card title={t('준비 체크리스트', 'Readiness checklist')}>
			<ol className="env-page__checks">
				{items.map((item) => (
					<li key={item.label}>
						<Badge tone={item.done ? 'success' : item.done === null ? 'neutral' : 'warning'}>
							{item.done ? t('완료', 'Done') : item.done === null ? t('선택', 'Optional') : t('설치 필요', 'Needs install')}
						</Badge>
						<span><b>{item.label}</b> <span className="muted">· {item.detail}</span></span>
					</li>
				))}
			</ol>
			{packages && (
				<>
					<p className="muted">
						{t(
							'WSL 의 저장소 폴더에서 아래 명령으로 학습 패키지를 설치해요.',
							'Install the training packages with this command in the repository folder in WSL.',
						)}
					</p>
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
			<PageHeader step={1} title={t('환경 점검', 'Environment')}>
				{t(
					'내 PC 로 어디까지 학습할 수 있는지 먼저 확인해요. 스튜디오가 읽은 값으로 자동 판정해요.',
					'First check how far this PC can train. The studio judges it from the values it reads.',
				)}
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
				: <p className="muted">{t('환경을 읽는 중…', 'Reading the environment…')}</p>}
			<EnvNotes />
			<a className="env-page__next" href="#/import">{t('데이터 가져오기로 이동 →', 'Go to Import data →')}</a>
		</div>
	);
}
