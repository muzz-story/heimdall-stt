import type { ReactElement } from 'react';

import type { Env } from '@/domains/environment';

/** 화면 아래에 출처를 밝혀야 하는 오픈소스예요 (이름 · 라이선스 · 주소). */
const CREDITS: [string, string, string][] = [
	['Whisper', 'MIT', 'https://github.com/openai/whisper'],
	['faster-whisper', 'MIT', 'https://github.com/SYSTRAN/faster-whisper'],
	['pyannote community-1', 'CC-BY-4.0', 'https://huggingface.co/pyannote/speaker-diarization-community-1'],
	['amCharts 5', '링크웨어', 'https://www.amcharts.com/'],
];

/** 작업 영역 맨 아래 줄이에요: 스튜디오 버전과 오픈소스 출처 표기. */
export function AppFooter({ env }: { env: Env | null }): ReactElement
{
	const version = env?.packages['heimdall-studio'];
	return (
		<footer className="app-footer">
			<span>
				Heimdall STT Studio{version ? ` v${version}` : ''} · 개인 연구용 한국어 STT
			</span>
			<ul className="app-footer__credits" aria-label="오픈소스 출처">
				{CREDITS.map(([name, license, url]) => (
					<li key={name}>
						<a href={url} target="_blank" rel="noreferrer">{name}</a> ({license})
					</li>
				))}
			</ul>
		</footer>
	);
}
