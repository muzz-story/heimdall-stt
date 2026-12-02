import { t } from '@/shared/i18n';

/** 감사 기록 한 줄이에요 (`GET /api/audit`). */
export interface AuditRow
{
	id: number;
	at: string;
	/** 한 사람. 로그인 전 · 계정 없는 모드면 null. */
	actor: string | null;
	ip: string;
	/** `PUT /api/settings/keys/{name}` 같은 경로 모양, CLI 면 `CLI user add`. */
	action: string;
	/** 경로 값 (`name=HF_TOKEN`). */
	target: string;
	status: number;
	detail: Record<string, unknown>;
}

/** 경로 모양 → 사람이 읽는 이름이에요. 없으면 경로 모양 그대로 보여요. */
export const ACTION_LABELS: Readonly<Record<string, string>> = {
	'POST /api/auth/setup': t('첫 관리자 만들기', 'Create first admin'),
	'POST /api/auth/login': t('로그인', 'Sign in'),
	'POST /api/auth/logout': t('로그아웃', 'Sign out'),
	'POST /api/auth/password': t('내 비밀번호 바꾸기', 'Change own password'),
	'POST /api/auth/users': t('계정 만들기', 'Create account'),
	'PUT /api/auth/users/{user_id}/role': t('역할 바꾸기', 'Change role'),
	'PUT /api/auth/users/{user_id}/password': t('비밀번호 다시 정하기', 'Reset password'),
	'DELETE /api/auth/users/{user_id}': t('계정 지우기', 'Delete account'),
	'CLI user add': t('계정 만들기 (명령줄)', 'Create account (CLI)'),
	'CLI user password': t('비밀번호 다시 정하기 (명령줄)', 'Reset password (CLI)'),
	'PUT /api/settings/keys/{name}': t('키 저장', 'Save key'),
	'DELETE /api/settings/keys/{name}': t('키 지우기', 'Delete key'),
	'POST /api/settings/keys/{name}/check': t('키 확인', 'Verify key'),
	'POST /api/reset': t('처음부터 다시 (초기화)', 'Start over (reset)'),
	'PUT /api/settings/language': t('학습 언어 바꾸기', 'Change training language'),
	'PUT /api/assistant': t('도우미 설정', 'Assistant settings'),
	'POST /api/assistant/{provider}/login': t('공급자 로그인 시작', 'Start provider sign-in'),
	'POST /api/assistant/{provider}/login/code': t('공급자 로그인 코드', 'Provider sign-in code'),
	'POST /api/assistant/openai/logout': t('ChatGPT 로그아웃', 'ChatGPT sign-out'),
	'GET /auth/callback': t('ChatGPT 로그인 돌아옴', 'ChatGPT sign-in returned'),
	'POST /api/jobs': t('작업 줄 세우기', 'Queue job'),
	'POST /api/jobs/{job_id}/cancel': t('작업 취소', 'Cancel job'),
	'POST /api/experiments': t('실험 만들기', 'Create experiment'),
	'POST /api/experiments/{experiment_id}/train': t('학습 시작', 'Start training'),
	'POST /api/experiments/{experiment_id}/bench': t('시간 · 메모리 재기', 'Measure time · memory'),
	'POST /api/experiments/{experiment_id}/cloud-pack': t('클라우드 패키지', 'Cloud package'),
	'POST /api/cloud-results': t('클라우드 결과 가져오기', 'Import cloud result'),
	'POST /api/models/{model_id}/merge': t('LoRA 합치기', 'Merge LoRA'),
	'POST /api/models/{model_id}/convert': t('변환', 'Convert'),
	'POST /api/models/{model_id}/publish': t('공개 패키지', 'Public package'),
	'POST /api/sources': t('출처 더하기', 'Add source'),
	'POST /api/uploads': t('녹음 올리기', 'Upload recordings'),
	'POST /api/imports': t('녹음 가져오기', 'Import recordings'),
	'POST /api/imports/hf': t('공개 데이터셋 가져오기', 'Import public dataset'),
	'PUT /api/clips/{clip_id}/speaker': t('화자 바꾸기', 'Change speaker'),
	'POST /api/rulebooks': t('규칙서 새 버전', 'New rulebook version'),
	'POST /api/datasets': t('데이터셋 만들기', 'Create dataset'),
	'POST /api/evalsets': t('평가셋 만들기', 'Create eval set'),
	'POST /api/evalsets/{name}/open-test': t('test 열기', 'Open test'),
	'POST /api/serve/start': t('서빙 시작', 'Start serving'),
	'POST /api/serve/stop': t('서빙 끄기', 'Stop serving'),
	'POST /api/terms': t('용어 더하기', 'Add term'),
	'DELETE /api/terms/{term}': t('용어 지우기', 'Delete term'),
};

/** 한 일을 사람이 읽는 이름으로 보여줘요. */
export function actionLabel(action: string): string
{
	return ACTION_LABELS[action] ?? action;
}

/** 덧붙인 값을 한 줄로 보여줘요 (작업은 `job-12 draft`). */
export function detailText(detail: Record<string, unknown>): string
{
	return Object.entries(detail)
		.map(([key, value]) =>
		{
			if (key === 'jobs' && Array.isArray(value))
			{
				return value.map((job: { id: number; kind: string }) => `job-${job.id} ${job.kind}`).join(', ');
			}
			return `${key} ${typeof value === 'object' ? JSON.stringify(value) : String(value)}`;
		})
		.join(' · ');
}
