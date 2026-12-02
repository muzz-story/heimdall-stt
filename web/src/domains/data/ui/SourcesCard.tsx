import { type FormEvent, type ReactElement, useState } from 'react';

import { t } from '@/shared/i18n';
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
		<Field label={t('종류', 'Kind')}>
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
		<form className="import-page__source" onSubmit={submit} aria-label={t('출처 더하기', 'Add a source')}>
			<h3 className="import-page__subhead">{t('출처 더하기', 'Add a source')}</h3>
			<div className="import-page__fields">
				<Field label={t('출처 id', 'Source id')} hint={t('영문 · 숫자 · - _ . 만 써요', 'Letters, digits, - _ . only')}>
					<input
						value={id}
						placeholder={t('예: meet-2026', 'e.g. meet-2026')}
						spellCheck={false}
						onChange={(event) => setId(event.target.value)}
					/>
				</Field>
				<KindField value={kind} onChange={setKind} />
				<Field label={t('라이선스 · 이용 조건', 'License · terms')} hint={t('받은 곳의 약관을 그대로 적어요', 'Copy the provider\'s terms exactly')}>
					<input
						value={license}
						placeholder={t('예: 직접 녹음 · 연구용 동의', 'e.g. own recording · research consent')}
						onChange={(event) => setLicense(event.target.value)}
					/>
				</Field>
			</div>
			<div className="import-page__submit">
				<Checkbox
					label={t('클라우드에 올려도 돼요', 'OK to upload to the cloud')}
					checked={upload}
					onChange={(event) => setUpload(event.target.checked)}
				/>
				<Checkbox
					label={t('공개할 때 같이 공개', 'Publish along with the model')}
					checked={publish}
					onChange={(event) => setPublish(event.target.checked)}
				/>
				<Button variant="primary" type="submit" disabled={!id.trim() || !license.trim()}>{t('장부에 더하기', 'Add to ledger')}</Button>
			</div>
		</form>
	);
}

/** 가져온 데이터 · 출처 장부예요. 가져오기를 하면 녹음 수 · 분량이 자동으로 늘어요. */
export function SourcesCard({ imports }: { imports: Imports }): ReactElement
{
	return (
		<Card
			title={t('가져온 데이터 · 출처 장부', 'Imported data · source ledger')}
			aside={<Badge tone="success">{t('자동으로 기록돼요', 'Recorded automatically')}</Badge>}
		>
			<DataTable label={t('출처 장부', 'Source ledger')}>
				<thead>
					<tr>
						<th>{t('출처', 'Source')}</th><th>{t('종류', 'Kind')}</th>
						<th className="data-table__num">{t('녹음', 'Recordings')}</th>
						<th className="data-table__num">{t('분량', 'Duration')}</th>
						<th className="data-table__num">{t('클립', 'Clips')}</th>
						<th>{t('라이선스', 'License')}</th><th>{t('클라우드', 'Cloud')}</th><th>{t('공개 시', 'On publish')}</th>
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
							<td>{row.upload ? t('올려도 돼요', 'Allowed') : t('안 올려요', 'Not uploaded')}</td>
							<td>{row.publish === 'include' ? t('같이 공개', 'Published') : t('빼요', 'Left out')}</td>
						</tr>
					))}
				</tbody>
			</DataTable>
			<AddSource imports={imports} />
		</Card>
	);
}
