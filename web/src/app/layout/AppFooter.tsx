import type { ReactElement } from 'react';

import type { Env } from '@/domains/environment';
import { t } from '@/shared/i18n';

/** 화면 아래에 출처를 밝혀야 하는 오픈소스예요 (이름 · 라이선스 · 주소). */
const CREDITS: [string, string, string][] = [
	['Whisper', 'MIT', 'https://github.com/openai/whisper'],
	['faster-whisper', 'MIT', 'https://github.com/SYSTRAN/faster-whisper'],
	['pyannote community-1', 'CC-BY-4.0', 'https://huggingface.co/pyannote/speaker-diarization-community-1'],
	['amCharts 5', t('링크웨어', 'linkware'), 'https://www.amcharts.com/'],
];

/** 작업 영역 맨 아래 줄이에요: 스튜디오 버전과 오픈소스 출처 표기. */
export function AppFooter({ env }: { env: Env | null }): ReactElement
{
	const version = env?.packages['heimdall-studio'];
	return (
		<footer className="app-footer">
			<span>
				Heimdall STT Studio{version ? ` v${version}` : ''} · {t('STT 파인튜닝을 배우는 도구', 'learn STT fine-tuning')}
			</span>
			<ul className="app-footer__credits" aria-label={t('오픈소스 출처', 'Open source credits')}>
				{CREDITS.map(([name, license, url]) => (
					<li key={name}>
						<a href={url} target="_blank" rel="noreferrer">{name}</a> ({license})
					</li>
				))}
			</ul>
		</footer>
	);
}
