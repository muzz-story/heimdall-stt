import { type FormEvent, type ReactElement, useState } from 'react';

import { errorText } from '@/shared/api/http';
import { t } from '@/shared/i18n';
import { Alert, Badge, Button, Card, Field } from '@/shared/ui';

import { checkKey, deleteKey, saveKey } from '../api/settingsApi';
import type { Key, KeyCheck, KeySource } from '../model/types';

const SOURCE: Record<Exclude<KeySource, null>, string> = {
	env: t('환경변수로 들어와 있어요', 'Set by environment variable'),
	file: t('넣어 뒀어요', 'Saved'),
};

function Checks({ checks }: { checks: readonly KeyCheck[] }): ReactElement
{
	return (
		<ul className="settings-page__checks" aria-label={t('확인 결과', 'Check results')}>
			{checks.map((check) => (
				<li key={check.label}>
					<Badge tone={check.ok ? 'success' : 'warning'}>{check.ok ? t('확인됨', 'Verified') : t('확인 필요', 'Needs attention')}</Badge>
					<span className="mono">{check.label}</span>
					{check.url ? <a href={check.url} target="_blank" rel="noreferrer">{check.message}</a> : check.message}
				</li>
			))}
		</ul>
	);
}

/** 키 하나의 카드예요. 값은 넣기만 하고, 다시 보여주지 않아요. */
interface KeyCardProps
{
	item: Key;
	onChange: (next: Key) => void;
}

export function KeyCard({ item, onChange }: KeyCardProps): ReactElement
{
	const [value, setValue] = useState('');
	const [checks, setChecks] = useState<KeyCheck[]>([]);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState('');
	const run = (action: () => Promise<Key & { checks?: KeyCheck[] }>): void =>
	{
		setBusy(true);
		setError('');
		action()
			.then((next) =>
			{
				onChange(next);
				setChecks(next.checks ?? []);
				setValue('');
			})
			.catch((reason: unknown) => setError(errorText(reason)))
			.finally(() => setBusy(false));
	};
	const submit = (event: FormEvent): void =>
	{
		event.preventDefault();
		run(() => saveKey(item.name, value));
	};
	const badge = item.source
		? <Badge tone="success">{SOURCE[item.source]}</Badge>
		: <Badge tone="neutral">{t('안 넣음', 'Not set')}</Badge>;
	return (
		<Card title={item.label} aside={badge}>
			<p className="muted">
				{t('쓰는 곳', 'Used by')}: {item.used}.{' '}
				<a href={item.url} target="_blank" rel="noreferrer">{t('여기서 만들어요', 'Create one here')}</a>.
			</p>
			{item.source === 'env' && (
				<Alert tone="info">
					{t(
						<>환경변수 <span className="mono">{item.name}</span> 가 있으면 여기서 넣은 값보다 먼저 써요.</>,
						<>The environment variable <span className="mono">{item.name}</span> wins over the value saved here.</>,
					)}
				</Alert>
			)}
			<form className="settings-page__form" onSubmit={submit}>
				<Field label={item.source ? t('새 값으로 바꾸기', 'Replace with a new value') : t('값 넣기', 'Value')}>
					<input
						type="password"
						autoComplete="off"
						spellCheck={false}
						value={value}
						onChange={(event) => setValue(event.target.value)}
					/>
				</Field>
				<Button variant="primary" type="submit" disabled={busy || !value.trim()}>
					{t('저장 · 확인', 'Save · verify')}
				</Button>
				{item.source && (
					<Button onClick={() => run(() => checkKey(item.name))} disabled={busy}>
						{t('다시 확인', 'Verify again')}
					</Button>
				)}
				{item.source === 'file' && (
					<Button variant="danger" onClick={() => run(() => deleteKey(item.name))} disabled={busy}>
						{t('지우기', 'Delete')}
					</Button>
				)}
			</form>
			{busy && <p className="muted">{t('확인하는 중…', 'Checking…')}</p>}
			{error && <Alert>{error}</Alert>}
			{checks.length > 0 && <Checks checks={checks} />}
		</Card>
	);
}
