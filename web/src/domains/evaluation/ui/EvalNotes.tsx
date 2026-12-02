import type { ReactElement } from 'react';

import { t } from '@/shared/i18n';
import { TechNote, TechNoteGrid } from '@/shared/ui';

/** 평가 화면의 기술 노트예요. */
export function EvalNotes(): ReactElement
{
	return (
		<TechNoteGrid>
			<TechNote title={t('CER 이 뭐야? 왜 WER 말고?', 'What is CER? Why not WER?')}>
				{t(
					<p>
						<b>CER</b>(글자 오류율) = 틀린 글자 수 ÷ 정답 글자 수. 정답 "회의실 예약"(5글자)을
						"회의실 예얏"으로 적으면 20% 예요.
					</p>,
					<p>
						<b>CER</b> (character error rate) = wrong characters ÷ reference
						characters. Writing one
						character wrong in a 5-character reference gives 20%.
					</p>,
				)}
				{t(
					<p>
						<b>WER</b> 은 단어 단위라, 한국어는 띄어쓰기 하나만 달라도 단어 전체가 틀린 걸로 쳐요.
						그래서 CER 로 봐요.
					</p>,
					<p>
						<b>WER</b> works per word, and in Korean a single spacing difference makes
						a whole word wrong.
						So CER is used.
					</p>,
				)}
			</TechNote>
			<TechNote title={t('±1.2%p 는 무슨 뜻이야?', 'What does ±1.2%p mean?')}>
				{t(
					<p>
						평가셋이 작으면 어떤 클립이 들어갔느냐에 따라 점수가 흔들려요. 클립을 바꿔 뽑아 여러 번 다시
						채점(부트스트랩)해서 <b>점수가 흔들리는 폭</b>을 구한 거예요.
					</p>,
					<p>
						With a small eval set the score depends on which clips are in it.
						Resampling the clips and scoring
						many times (bootstrap) gives <b>how far the score moves</b>.
					</p>,
				)}
				<p>
					{t(
						'두 모델의 범위가 겹치면 "확실히 좋아졌다" 고 말하기 어려워요. 평가셋을 늘리면 범위가 좁아져요.',
						'If two models\' ranges overlap, you can\'t say it "clearly improved". A bigger eval set narrows the range.',
					)}
				</p>
			</TechNote>
			<TechNote title={t('정규화는 왜 해?', 'Why normalize?')}>
				{t(
					<p>
						"3시." 와 "3시" 가 마침표 하나로 틀린 걸로 치면 억울하죠. 채점 전에
						<b> 문장부호 · 숫자 · 띄어쓰기를 같은 규칙으로</b> 맞춰요.
					</p>,
					<p>
						Counting "3 pm." against "3 pm" as wrong over one period would be unfair.
						Before scoring,
						<b> punctuation, numbers and spacing follow the same rules</b>.
					</p>,
				)}
				<p>
					{t(
						'이 규칙은 검수 때 쓰는 전사 규칙서와 같아요. 규칙서가 다르면 점수끼리 비교할 수 없어요.',
						'These are the same rules as the transcription rulebook used in review. Scores from different rulebooks can\'t be compared.',
					)}
				</p>
			</TechNote>
			<TechNote title={t('test 는 왜 잠가?', 'Why lock test?')}>
				{t(
					<p>
						test 점수를 보고 모델을 고치면, 모르는 사이에 시험지에 맞춘 모델이 돼요. 그래서 고르기는 dev 로만 하고,
						test 는 <b>최종 발표 때만</b> 열어요.
					</p>,
					<p>
						Tuning a model on test scores quietly fits it to the exam. So choosing uses
						dev only, and test opens
						<b> only for the final report</b>.
					</p>,
				)}
				<p>
					{t(
						'연 시각 · 모델은 평가셋 폴더의 열람 기록에 남아서, 공개할 때 몇 번 열었는지 같이 적어요.',
						'When and with which model it was opened is logged in the eval set folder, and the count is stated when publishing.',
					)}
				</p>
			</TechNote>
		</TechNoteGrid>
	);
}
