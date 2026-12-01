import { type FormEvent, type ReactElement, useState } from 'react';

import { Badge, Button, Card, Checkbox, DataTable, Field } from '@/shared/ui';

import { addSource } from '../api/importApi';
import type { Imports } from '../hooks/useImport';
import { hoursText, KIND_LABELS, type SourceKind } from '../model/sources';

const KINDS = Object.entries(KIND_LABELS) as [SourceKind, string][];

interface KindProps
{
	value: SourceKind;
	onChange: (next: SourceKind) => void;
}

function KindField({ value, onChange }: KindProps): ReactElement
{
	return (
		<Field label="종류">
			<select value={value} onChange={(event) => onChange(event.target.value as SourceKind)}>
				{KINDS.map(([kind, label]) => <option key={kind} value={kind}>{label}</option>)}
			</select>
		</Field>
	);
}

/** 출처 장부에 한 줄 더해요. 같은 id 면 내용을 바꿔요. */
function AddSource({ imports }: { imports: Imports }): ReactElement
{
	const [id, setId] = useState('');
	const [kind, setKind] = useState<SourceKind>('own');
	const [license, setLicense] = useState('');
	const [upload, setUpload] = useState(false);
	const [publish, setPublish] = useState(false);
	const submit = (event: FormEvent): void =>
	{
		event.preventDefault();
		const request = { id: id.trim(), kind, license: license.trim(), upload, publish: publish ? 'include' : 'exclude' } as const;
		void imports.run(() => addSource(request)).then((ok) => ok && setId(''));
	};
	return (
		<form className="import-page__source" onSubmit={submit} aria-label="출처 더하기">
			<h3 className="import-page__subhead">출처 더하기</h3>
			<div className="import-page__fields">
				<Field label="출처 id" hint="영문 · 숫자 · - _ . 만 써요">
					<input
						value={id}
						placeholder="예: meet-2026"
						spellCheck={false}
						onChange={(event) => setId(event.target.value)}
					/>
				</Field>
				<KindField value={kind} onChange={setKind} />
				<Field label="라이선스 · 이용 조건" hint="받은 곳의 약관을 그대로 적어요">
					<input
						value={license}
						placeholder="예: 직접 녹음 · 연구용 동의"
						onChange={(event) => setLicense(event.target.value)}
					/>
				</Field>
			</div>
			<div className="import-page__submit">
				<Checkbox label="클라우드에 올려도 돼요" checked={upload} onChange={(event) => setUpload(event.target.checked)} />
				<Checkbox label="공개할 때 같이 공개" checked={publish} onChange={(event) => setPublish(event.target.checked)} />
				<Button variant="primary" type="submit" disabled={!id.trim() || !license.trim()}>장부에 더하기</Button>
			</div>
		</form>
	);
}

/** 가져온 데이터 · 출처 장부예요. 가져오기를 하면 녹음 수 · 분량이 자동으로 늘어요. */
export function SourcesCard({ imports }: { imports: Imports }): ReactElement
{
	return (
		<Card title="가져온 데이터 · 출처 장부" aside={<Badge tone="success">자동으로 기록돼요</Badge>}>
			<DataTable label="출처 장부">
				<thead>
					<tr>
						<th>출처</th><th>종류</th><th className="data-table__num">녹음</th>
						<th className="data-table__num">분량</th><th className="data-table__num">클립</th>
						<th>라이선스</th><th>클라우드</th><th>공개 시</th>
					</tr>
				</thead>
				<tbody>
					{(imports.data ?? []).map((row) => (
						<tr key={row.id}>
							<td className="mono">{row.id}</td>
							<td>{KIND_LABELS[row.kind]}</td>
							<td className="data-table__num">{row.files.toLocaleString('ko-KR')}</td>
							<td className="data-table__num">{hoursText(row.seconds)}</td>
							<td className="data-table__num">{row.clips.toLocaleString('ko-KR')}</td>
							<td>{row.license}</td>
							<td>{row.upload ? '올려도 돼요' : '안 올려요'}</td>
							<td>{row.publish === 'include' ? '같이 공개' : '빼요'}</td>
						</tr>
					))}
				</tbody>
			</DataTable>
			<AddSource imports={imports} />
		</Card>
	);
}
