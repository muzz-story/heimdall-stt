import './RulebookCard.css';

import { type ReactElement, useCallback, useEffect, useState } from 'react';

import { errorText } from '@/shared/api/http';
import { Alert, Badge, Button, Card, CodeBlock, Field } from '@/shared/ui';

import { fetchRulebooks, saveRulebook } from '../api/clipApi';
import { nextVersion, withVersion } from '../model/review';
import type { Rulebook } from '../model/types';

interface EditorProps
{
	base: Rulebook;
	taken: string[];
	onSaved: (id: string) => void;
	onCancel: () => void;
}

/** 지금 버전을 바탕으로 새 버전을 만들어요. 규칙서는 만든 뒤 잠겨서 고친 것은 늘 새 버전이에요. */
function RulebookEditor({ base, taken, onSaved, onCancel }: EditorProps): ReactElement
{
	const [id, setId] = useState(() => nextVersion(base.id, taken));
	const [text, setText] = useState(() => withVersion(base.text, id));
	const [error, setError] = useState('');
	const rename = (next: string): void =>
	{
		setId(next);
		setText((now) => withVersion(now, next));
	};
	const save = (): void =>
	{
		setError('');
		saveRulebook({ id, text })
			.then(() => onSaved(id))
			.catch((e: unknown) => setError(errorText(e)));
	};
	return (
		<div className="rulebook-card__editor">
			<Field label="새 버전 이름" inline>
				<input value={id} onChange={(e) => rename(e.target.value)} className="mono" />
			</Field>
			<Field label={`${base.id} 를 바탕으로 고쳐요 (YAML)`}>
				<textarea
					className="rulebook-card__text mono"
					value={text}
					rows={10}
					spellCheck={false}
					onChange={(e) => setText(e.target.value)}
				/>
			</Field>
			{error && <Alert>{error}</Alert>}
			<p className="muted">
				저장하면 잠겨서 다시 고칠 수 없어요. 규칙서가 다른 점수끼리는 비교하지 않으니, 실험을 만들 때 새 버전을
				골라 원본과 내 모델을 다시 채점해요.
			</p>
			<div className="rulebook-card__actions">
				<Button onClick={onCancel}>그만두기</Button>
				<Button variant="primary" onClick={save} disabled={!id.trim()}>새 버전으로 저장</Button>
			</div>
		</div>
	);
}

/** 전사 규칙서 원문이에요. 검수할 때와 채점 전 정규화에 같은 규칙서를 써요. 고치면 새 버전이 생겨요. */
export function RulebookCard(): ReactElement
{
	const [rulebooks, setRulebooks] = useState<Rulebook[]>([]);
	const [chosen, setChosen] = useState('');
	const [editing, setEditing] = useState(false);
	const load = useCallback((pick?: string) =>
	{
		fetchRulebooks().then((list) =>
		{
			setRulebooks(list);
			setChosen(pick ?? list[list.length - 1]?.id ?? '');
		}).catch(() => setRulebooks([]));
	}, []);
	useEffect(() => load(), [load]);
	const rulebook = rulebooks.find((item) => item.id === chosen);
	const aside = rulebooks.length > 1
		? (
			<Field label="버전" inline>
				<select
					value={chosen}
					onChange={(e) => setChosen(e.target.value)}
					disabled={editing}
				>
					{rulebooks.map((item) => <option key={item.id}>{item.id}</option>)}
				</select>
			</Field>
		)
		: <Badge tone="primary">검수 · 채점에 같이 적용</Badge>;
	const saved = (id: string): void =>
	{
		setEditing(false);
		load(id);
	};
	return (
		<Card title="전사 규칙서" aside={aside}>
			<p className="muted">헷갈리면 여기만 보면 돼요. 검수할 때와 채점 전에 글자를 맞출 때 같은 규칙서를 써요.</p>
			{rulebook && editing && (
				<RulebookEditor
					base={rulebook}
					taken={rulebooks.map((item) => item.id)}
					onSaved={saved}
					onCancel={() => setEditing(false)}
				/>
			)}
			{rulebook && !editing && (
				<>
					<CodeBlock>{rulebook.text}</CodeBlock>
					<Button size="sm" onClick={() => setEditing(true)}>고쳐서 새 버전 만들기</Button>
				</>
			)}
			{!rulebook && <p className="muted">[규칙서 없음]</p>}
		</Card>
	);
}
