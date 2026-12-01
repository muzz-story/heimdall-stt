import { type ReactElement, useEffect, useState } from 'react';

import { errorText } from '@/shared/api/http';
import { Alert, Button, Card, Field } from '@/shared/ui';

import { fetchLanguage, saveLanguage } from '../api/settingsApi';
import type { LanguageSetting } from '../model/types';

/** 스튜디오 언어 (관리자만): AI 초안 · 새 실험 · 가져오기 · 바로 테스트가 쓰는 Whisper 언어예요. */
export function LanguageCard(): ReactElement
{
	const [setting, setSetting] = useState<LanguageSetting | null>(null);
	const [picked, setPicked] = useState('');
	const [error, setError] = useState('');
	const [saved, setSaved] = useState(false);
	useEffect(() =>
	{
		fetchLanguage()
			.then((next) =>
			{
				setSetting(next);
				setPicked(next.language);
			})
			.catch((reason: unknown) => setError(errorText(reason)));
	}, []);
	const save = (): void =>
	{
		setError('');
		saveLanguage(picked)
			.then((next) =>
			{
				setSetting(next);
				setSaved(true);
			})
			.catch((reason: unknown) => setError(errorText(reason)));
	};
	const choices = [...(setting?.choices ?? [])].sort((a, b) => a.name.localeCompare(b.name));
	return (
		<Card title="학습 언어" aside={<span className="mono">{setting?.language ?? ''}</span>}>
			<p className="muted">
				AI 초안 · 새 실험 · 공개 데이터 가져오기 · 바로 테스트가 이 언어를 써요. 실험은 만들 때의 언어를 config.yaml 에
				남기고, 채점은 그 실험의 언어로 해요. 이미 만든 실험은 바꿔도 그대로예요.
			</p>
			<div className="settings-page__form">
				<Field label="언어">
					<select
						value={picked}
						onChange={(event) =>
						{
							setPicked(event.target.value);
							setSaved(false);
						}}
					>
						{choices.map((choice) => (
							<option key={choice.code} value={choice.code}>
								{`${choice.name} (${choice.code})`}
							</option>
						))}
					</select>
				</Field>
				<Button variant="primary" disabled={!setting || picked === setting.language} onClick={save}>
					저장
				</Button>
			</div>
			{picked && picked !== 'ko' && (
				<p className="muted settings-page__warning">
					한국어가 아니면 공개 데이터의 AI Hub 전사 표시 정리는 하지 않아요. 채점은 글자 단위 오류율(CER)이에요.
				</p>
			)}
			{saved && <Alert tone="info">저장했어요.</Alert>}
			{error && <Alert>{error}</Alert>}
		</Card>
	);
}
