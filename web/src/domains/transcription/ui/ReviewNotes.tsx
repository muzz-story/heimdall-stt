import type { ReactElement } from 'react';

import { formatPercent } from '@/shared/lib/format';
import { TechNote, TechNoteGrid } from '@/shared/ui';

import { LOW_WORD_PROB } from '../model/review';

/** 검수 화면의 기술 노트예요. */
export function ReviewNotes(): ReactElement
{
	return (
		<TechNoteGrid>
			<TechNote title="전사 규칙이 왜 제일 중요해?">
				<p>
					"3시" 와 "세 시" 를 클립마다 다르게 적으면, 모델은 소리가 아니라 <b>들쭉날쭉한 표기</b>를 배워요.
					점수도 실력이 아니라 표기 차이를 재게 돼요.
				</p>
				<p>그래서 규칙서는 검수할 때도, 채점 전에 글자를 맞출 때(정규화)도 <b>똑같은 걸</b> 써요.</p>
			</TechNote>
			<TechNote title="주황 밑줄은 어떻게 나와?">
				<p>
					Whisper 는 글자 조각(토큰)을 하나씩 적을 때마다 <b>"이게 맞을 확률"</b> 도 같이 계산해요.
					낱말 안에서 가장 낮은 확률이 {formatPercent(LOW_WORD_PROB)} 보다 낮으면 밑줄을 쳐요.
				</p>
				<p>전체를 다 듣지 않고 <b>밑줄 친 곳만 확인</b>하면 돼서 검수가 빨라져요.</p>
			</TechNote>
			<TechNote title="빈 정답 클립은 왜 넣어?">
				<p>
					Whisper 는 조용한 구간에서 <b>없는 문장을 지어내는</b> 버릇이 있어요(환각). "말 없음" 으로 표시한
					빈 정답 클립을 조금 섞어 주면 이 버릇이 줄어요.
				</p>
			</TechNote>
			<TechNote title="AI 초안을 그대로 쓰면 안 돼?">
				<p>초안을 그대로 정답으로 쓰면 <b>초안 모델의 실수까지</b> 배워서, 그 모델보다 나아질 수가 없어요.</p>
				<p>초안은 오픈 모델(large-v3)로만 만들어요. 상용 STT API 출력은 학습 정답으로 쓰지 않아요.</p>
			</TechNote>
		</TechNoteGrid>
	);
}
