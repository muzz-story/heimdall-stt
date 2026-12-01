import type { ReactElement } from 'react';

import { TechNote, TechNoteGrid } from '@/shared/ui';

/** 학습 화면의 기술 노트예요. */
export function TrainNotes(): ReactElement
{
	return (
		<TechNoteGrid>
			<TechNote title="손실과 CER 은 뭐가 달라?">
				<p><b>손실(loss)</b>은 학습셋에서 틀린 정도, <b>CER</b> 은 dev 평가셋에서 글자를 틀린 비율이에요.</p>
				<p>
					손실만 내려가고 CER 이 오르면 외우기만 하는 거라 멈춰야 해요. 학습이 끝나면 CER 이 가장 낮았던
					체크포인트를 final 로 남겨요.
				</p>
			</TechNote>
			<TechNote title="남은 시간은 어떻게 계산해?">
				<p>
					남은 스텝 × <b>최근 스텝당 평균 시간</b>이에요. 처음 몇 스텝은 준비 때문에 느려서 빼고
					<b> 계속 다시 계산</b>해요.
				</p>
			</TechNote>
			<TechNote title="배치 1 × 누적 16 은 뭐야?">
				<p>
					한 번에 16개를 넣으면 메모리가 넘쳐서, <b>1개씩 16번 넣고 결과를 모아 한 번에 반영</b>해요.
					효과는 배치 16 과 거의 같아요.
				</p>
			</TechNote>
		</TechNoteGrid>
	);
}
