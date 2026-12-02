import type { ReactElement } from 'react';

import { t } from '@/shared/i18n';
import { TechNote, TechNoteGrid } from '@/shared/ui';

/** 1단계 기술 노트예요: 앱 구조 · VRAM · WSL2. */
export function EnvNotes(): ReactElement
{
	return (
		<TechNoteGrid>
			<TechNote title={t('이 앱은 어떻게 돌아가?', 'How does this app work?')}>
				{t(
					<p>
						웹 화면 → API 서버(FastAPI) → <b>작업 큐</b>(PostgreSQL) → 워커(GPU · CPU) 순서예요.
						학습처럼 오래 걸리는 일은 작업 큐에 들어가서 뒤에서 돌아요. 그래서 화면을 닫아도 학습은 계속돼요.
					</p>,
					<p>
						Web UI → API server (FastAPI) → <b>job queue</b> (PostgreSQL) → workers
						(GPU, CPU).
						Long work such as training goes into the job queue and runs in the
						background, so
						training continues when you close the page.
					</p>,
				)}
				<p>
					{t(
						'학습은 GPU 워커가, 실제 받아쓰기 서비스는 CPU 서빙이 맡아요. 만드는 곳과 쓰는 곳을 나눈 것이 핵심이에요.',
						'The GPU worker trains; CPU serving handles real transcription. Separating where models are made from where they are used is the key idea.',
					)}
				</p>
			</TechNote>
			<TechNote title={t('VRAM 이 왜 그렇게 중요해?', 'Why does VRAM matter so much?')}>
				{t(
					<p>
						학습할 땐 GPU 메모리에 <b>모델 + 기울기 + 옵티마이저 상태 + 중간 계산값</b>이 한꺼번에 올라가요.
						모델 크기의 4~8배가 필요할 때도 있어요.
					</p>,
					<p>
						Training puts the <b>model + gradients + optimizer state +
							activations</b> into GPU
						memory at once. That can take 4–8 times the model size.
					</p>,
				)}
				<p>
					{t(
						'하나라도 안 들어가면 "Out of Memory" 로 멈춰요. 그래서 VRAM 을 보고 할 수 있는 학습 방법을 먼저 골라줘요.',
						'If any of it doesn\'t fit, training stops with "Out of Memory". So the studio checks VRAM first and picks the methods you can run.',
					)}
				</p>
			</TechNote>
			<TechNote title={t('WSL2 는 왜 깔아?', 'Why install WSL2?')}>
				{t(
					<p>
						WSL2 는 <b>Windows 안에서 리눅스를 돌리는 기능</b>이에요. AI 학습 도구 대부분이 리눅스
						기준이라 에러가 훨씬 적어요.
					</p>,
					<p>
						WSL2 <b>runs Linux inside Windows</b>. Most AI training tools target Linux,
						so far
						fewer errors.
					</p>,
				)}
				<p>
					{t(
						'GPU 도 그대로 써서 속도 손해는 거의 없어요. 화면 출력을 내장 그래픽으로 옮기면 VRAM 을 약 2GB 더 쓸 수 있어요 (Windows 설정 → 디스플레이 → 그래픽에서 앱마다 고를 수 있어요).',
						'It uses the GPU directly, so there is almost no speed loss. Moving display output to integrated graphics frees about 2GB of VRAM (Windows Settings → Display → Graphics, per app).',
					)}
				</p>
			</TechNote>
		</TechNoteGrid>
	);
}
