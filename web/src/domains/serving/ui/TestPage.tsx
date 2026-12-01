import './TestPage.css';

import { type ReactElement, useState } from 'react';

import { PageHeader, TechNote, TechNoteGrid } from '@/shared/ui';

import { useServer } from '../hooks/useServer';
import { PublishCard } from './PublishCard';
import { QuickTest } from './QuickTest';
import { DiarizeCard, ServerCard, TermCard } from './ServerCards';

function TestNotes(): ReactElement
{
	return (
		<TechNoteGrid>
			<TechNote title="용어 사전은 어떻게 동작해?">
				<p>받아쓰기 직전에 모델에게 <b>"이런 낱말이 나올 수 있어"</b> 하고 힌트를 줘요. faster-whisper 의 <span className="mono">hotwords</span> 기능이에요.</p>
				<p>학습이 필요 없어서 제일 먼저 해볼 만해요. 너무 많이 넣으면 엉뚱한 곳에도 그 낱말이 나올 수 있어요.</p>
			</TechNote>
			<TechNote title="화자 분리는 어떻게 붙어?">
				<p>받아쓰기와 화자 분리는 <b>따로 도는 두 모델</b>이에요. 받아쓰기는 "몇 초에 무슨 말", 화자 분리는 "몇 초에 누가"를 알려줘요.</p>
				<p>낱말마다 시간이 가장 많이 겹치는 화자를 붙이고, 화자가 바뀌는 곳에서 구간을 나눠요. 그래서 내 모델을 바꿔도 화자 분리는 그대로 써요.</p>
			</TechNote>
			<TechNote title="CPU 실시간은 왜 어려워?">
				<p>Whisper 는 30초 단위로 듣도록 만들어져서, 말하는 즉시 글자를 내보내는 구조가 아니에요.</p>
				<p>파일 받아쓰기는 CPU 로 충분하지만, 실시간이 필요하면 small 처럼 작은 모델을 따로 학습하거나 GPU 를 써요.</p>
			</TechNote>
		</TechNoteGrid>
	);
}

/** 10단계 테스트: API 서버를 띄우고, 파일 · 마이크로 바로 받아써 보고, 공개 패키지로 묶어요. */
export function TestPage(): ReactElement
{
	const server = useServer();
	const [diarize, setDiarize] = useState(false);
	const [terms, setTerms] = useState<string[]>([]);
	return (
		<div className="test-page">
			<PageHeader step={10} title="테스트">
				변환한 모델로 API 서버를 띄우고, 파일이나 마이크로 바로 받아써 봐요. 잘 되면 공개 패키지로 묶어요.
			</PageHeader>
			<div className="test-page__columns">
				<div className="test-page__column">
					<DiarizeCard server={server} diarize={diarize} onChange={setDiarize} />
					<TermCard terms={terms} onChange={setTerms} />
					<ServerCard server={server} diarize={diarize} terms={terms} />
				</div>
				<div className="test-page__column test-page__column--wide">
					<QuickTest server={server} diarize={diarize} />
				</div>
			</div>
			<PublishCard />
			<TestNotes />
		</div>
	);
}
