import type { ReactElement } from 'react';

import { t } from '@/shared/i18n';
import { TechNote, TechNoteGrid } from '@/shared/ui';

/** 학습 화면의 기술 노트예요. */
export function TrainNotes(): ReactElement
{
	return (
		<TechNoteGrid>
			<TechNote title={t('손실과 CER 은 뭐가 달라?', 'How do loss and CER differ?')}>
				{t(
					<p><b>손실(loss)</b>은 학습셋에서 틀린 정도, <b>CER</b> 은 dev 평가셋에서 글자를 틀린 비율이에요.</p>,
					<p><b>Loss</b> is how wrong the model is on the training set; <b>CER</b> is the
						share of wrong characters on the dev set.</p>,
				)}
				<p>
					{t(
						'손실만 내려가고 CER 이 오르면 외우기만 하는 거라 멈춰야 해요. 학습이 끝나면 CER 이 가장 낮았던 체크포인트를 final 로 남겨요.',
						'If loss falls while CER rises, the model is only memorizing, so stop. At the end, the checkpoint with the lowest CER is kept as final.',
					)}
				</p>
			</TechNote>
			<TechNote title={t('남은 시간은 어떻게 계산해?', 'How is the time left computed?')}>
				{t(
					<p>
						남은 스텝 × <b>최근 스텝당 평균 시간</b>이에요. 처음 몇 스텝은 준비 때문에 느려서 빼고
						<b> 계속 다시 계산</b>해요.
					</p>,
					<p>
						Steps left × <b>recent average time per step</b>. The first few steps are
						slow from warm-up, so they
						are skipped, and it is <b>recomputed continuously</b>.
					</p>,
				)}
			</TechNote>
			<TechNote title={t('배치 1 × 누적 16 은 뭐야?', 'What is batch 1 × accumulation 16?')}>
				{t(
					<p>
						한 번에 16개를 넣으면 메모리가 넘쳐서, <b>1개씩 16번 넣고 결과를 모아 한 번에 반영</b>해요.
						효과는 배치 16 과 거의 같아요.
					</p>,
					<p>
						Feeding 16 at once overflows memory, so it <b>feeds 1 at a time, 16 times,
							and applies the sum at
							once</b>. The effect is almost the same as batch 16.
					</p>,
				)}
			</TechNote>
		</TechNoteGrid>
	);
}
