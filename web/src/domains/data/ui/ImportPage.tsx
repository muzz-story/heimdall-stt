import './ImportPage.css';

import type { ReactElement } from 'react';

import { Alert, PageHeader, TechNote, TechNoteGrid } from '@/shared/ui';

import { useImport } from '../hooks/useImport';
import { importName, importText } from '../model/sources';
import { FolderCard, HubCard, RecordingCard, TtsCard } from './ImportCards';
import { JobList } from './JobList';
import { SourcesCard } from './SourcesCard';

function ImportNotes(): ReactElement
{
	return (
		<TechNoteGrid>
			<TechNote title="출처 장부가 왜 필요해?">
				<p>모델은 학습한 데이터의 흔적을 품고 있어요. 모델을 공개하려면 <b>무슨 데이터로, 어떤 조건에서</b> 학습했는지 밝힐 수 있어야 해요.</p>
				<p>
					다시 배포할 수 없는 데이터(AI Hub 등)는 장부에 표시해 두면 클라우드 · 공개 패키지에서 자동으로 빠지고,
					모델 카드에 출처가 들어가요.
				</p>
			</TechNote>
			<TechNote title="어떤 음성이 좋은 학습 데이터야?">
				<p><b>실제로 쓸 환경과 비슷한 소리</b>가 제일 좋아요. 회의록이 목표면 회의 녹음, 전화가 목표면 전화 음질이요.</p>
				<p>그다음은 여러 사람의 목소리, 그리고 정확한 정답 글자예요. 틀린 정답 1시간은 맞는 정답 10분보다 해로울 수 있어요.</p>
			</TechNote>
		</TechNoteGrid>
	);
}

/** 2단계 데이터 가져오기: 녹음 · 폴더 · 공개 데이터셋을 가져오고 출처 장부에 같이 적어요. */
export function ImportPage(): ReactElement
{
	const imports = useImport();
	return (
		<div className="import-page">
			<PageHeader step={2} title="데이터 가져오기">
				음성을 모으고 어디서 왔는지 같이 적어둬요. 출처를 적어둬야 나중에 공개할 때 안전해요.
			</PageHeader>
			{imports.error && <Alert>{imports.error}</Alert>}
			<div className="import-page__cards">
				<RecordingCard imports={imports} />
				<FolderCard imports={imports} />
				<HubCard imports={imports} />
				<TtsCard />
			</div>
			<JobList
				title="가져오기 작업"
				jobs={imports.jobs}
				name={importName}
				result={importText}
				run={imports.run}
			/>
			<SourcesCard imports={imports} />
			<ImportNotes />
			<a className="import-page__next" href="#/preprocess">전처리로 이동 →</a>
		</div>
	);
}
