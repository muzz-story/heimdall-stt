import './ImportPage.css';

import type { ReactElement } from 'react';

import { t } from '@/shared/i18n';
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
			<TechNote title={t('출처 장부가 왜 필요해?', 'Why a source ledger?')}>
				{t(
					<p>모델은 학습한 데이터의 흔적을 품고 있어요. 모델을 공개하려면 <b>무슨 데이터로, 어떤 조건에서</b> 학습했는지 밝힐 수 있어야
						해요.</p>,
					<p>A model carries traces of its training data. To publish one you must be able
						to say <b>which data, under which terms</b> it learned from.</p>,
				)}
				<p>
					{t(
						'다시 배포할 수 없는 데이터(AI Hub 등)는 장부에 표시해 두면 클라우드 · 공개 패키지에서 자동으로 빠지고, 모델 카드에 출처가 들어가요.',
						'Data that can\'t be redistributed (AI Hub and so on), once marked in the ledger, is left out of cloud and public packages automatically, and the sources go into the model card.',
					)}
				</p>
			</TechNote>
			<TechNote title={t('어떤 음성이 좋은 학습 데이터야?', 'What audio makes good training data?')}>
				{t(
					<p><b>실제로 쓸 환경과 비슷한 소리</b>가 제일 좋아요. 회의록이 목표면 회의 녹음, 전화가 목표면 전화 음질이요.</p>,
					<p><b>Sound like where it will really be used</b> is best: meeting recordings
						for minutes, phone quality for calls.</p>,
				)}
				<p>
					{t(
						'그다음은 여러 사람의 목소리, 그리고 정확한 정답 글자예요. 틀린 정답 1시간은 맞는 정답 10분보다 해로울 수 있어요.',
						'Next come many voices and accurate labels. An hour of wrong labels can hurt more than ten minutes of right ones helps.',
					)}
				</p>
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
			<PageHeader step={2} title={t('데이터 가져오기', 'Import data')}>
				{t(
					'음성을 모으고 어디서 왔는지 같이 적어둬요. 출처를 적어둬야 나중에 공개할 때 안전해요.',
					'Collect audio and record where it came from. Recorded sources keep you safe when you publish later.',
				)}
			</PageHeader>
			{imports.error && <Alert>{imports.error}</Alert>}
			<div className="import-page__cards">
				<RecordingCard imports={imports} />
				<FolderCard imports={imports} />
				<HubCard imports={imports} />
				<TtsCard />
			</div>
			<JobList
				title={t('가져오기 작업', 'Import jobs')}
				jobs={imports.jobs}
				name={importName}
				result={importText}
				run={imports.run}
			/>
			<SourcesCard imports={imports} />
			<ImportNotes />
			<a className="import-page__next" href="#/preprocess">{t('전처리로 이동 →', 'Go to Preprocess →')}</a>
		</div>
	);
}
