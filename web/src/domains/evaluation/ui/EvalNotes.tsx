import type { ReactElement } from 'react';

import { TechNote, TechNoteGrid } from '@/shared/ui';

/** 평가 화면의 기술 노트예요. */
export function EvalNotes(): ReactElement
{
	return (
		<TechNoteGrid>
			<TechNote title="CER 이 뭐야? 왜 WER 말고?">
				<p>
					<b>CER</b>(글자 오류율) = 틀린 글자 수 ÷ 정답 글자 수. 정답 "회의실 예약"(5글자)을
					"회의실 예얏"으로 적으면 20% 예요.
				</p>
				<p>
					<b>WER</b> 은 단어 단위라, 한국어는 띄어쓰기 하나만 달라도 단어 전체가 틀린 걸로 쳐요.
					그래서 CER 로 봐요.
				</p>
			</TechNote>
			<TechNote title="±1.2%p 는 무슨 뜻이야?">
				<p>
					평가셋이 작으면 어떤 클립이 들어갔느냐에 따라 점수가 흔들려요. 클립을 바꿔 뽑아 여러 번 다시
					채점(부트스트랩)해서 <b>점수가 흔들리는 폭</b>을 구한 거예요.
				</p>
				<p>두 모델의 범위가 겹치면 "확실히 좋아졌다" 고 말하기 어려워요. 평가셋을 늘리면 범위가 좁아져요.</p>
			</TechNote>
			<TechNote title="정규화는 왜 해?">
				<p>
					"3시." 와 "3시" 가 마침표 하나로 틀린 걸로 치면 억울하죠. 채점 전에
					<b> 문장부호 · 숫자 · 띄어쓰기를 같은 규칙으로</b> 맞춰요.
				</p>
				<p>이 규칙은 검수 때 쓰는 전사 규칙서와 같아요. 규칙서가 다르면 점수끼리 비교할 수 없어요.</p>
			</TechNote>
			<TechNote title="test 는 왜 잠가?">
				<p>
					test 점수를 보고 모델을 고치면, 모르는 사이에 시험지에 맞춘 모델이 돼요. 그래서 고르기는 dev 로만 하고,
					test 는 <b>최종 발표 때만</b> 열어요.
				</p>
				<p>연 시각 · 모델은 평가셋 폴더의 열람 기록에 남아서, 공개할 때 몇 번 열었는지 같이 적어요.</p>
			</TechNote>
		</TechNoteGrid>
	);
}
