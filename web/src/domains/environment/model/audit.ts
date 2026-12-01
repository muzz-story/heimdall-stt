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
	'POST /api/auth/setup': '첫 관리자 만들기',
	'POST /api/auth/login': '로그인',
	'POST /api/auth/logout': '로그아웃',
	'POST /api/auth/password': '내 비밀번호 바꾸기',
	'POST /api/auth/users': '계정 만들기',
	'PUT /api/auth/users/{user_id}/role': '역할 바꾸기',
	'PUT /api/auth/users/{user_id}/password': '비밀번호 다시 정하기',
	'DELETE /api/auth/users/{user_id}': '계정 지우기',
	'CLI user add': '계정 만들기 (명령줄)',
	'CLI user password': '비밀번호 다시 정하기 (명령줄)',
	'PUT /api/settings/keys/{name}': '키 저장',
	'DELETE /api/settings/keys/{name}': '키 지우기',
	'POST /api/settings/keys/{name}/check': '키 확인',
	'POST /api/reset': '처음부터 다시 (초기화)',
	'PUT /api/settings/language': '학습 언어 바꾸기',
	'PUT /api/assistant': '도우미 설정',
	'POST /api/assistant/{provider}/login': '공급자 로그인 시작',
	'POST /api/assistant/{provider}/login/code': '공급자 로그인 코드',
	'POST /api/assistant/openai/logout': 'ChatGPT 로그아웃',
	'GET /auth/callback': 'ChatGPT 로그인 돌아옴',
	'POST /api/jobs': '작업 줄 세우기',
	'POST /api/jobs/{job_id}/cancel': '작업 취소',
	'POST /api/experiments': '실험 만들기',
	'POST /api/experiments/{experiment_id}/train': '학습 시작',
	'POST /api/experiments/{experiment_id}/bench': '시간 · 메모리 재기',
	'POST /api/experiments/{experiment_id}/cloud-pack': '클라우드 패키지',
	'POST /api/cloud-results': '클라우드 결과 가져오기',
	'POST /api/models/{model_id}/merge': 'LoRA 합치기',
	'POST /api/models/{model_id}/convert': '변환',
	'POST /api/models/{model_id}/publish': '공개 패키지',
	'POST /api/sources': '출처 더하기',
	'POST /api/uploads': '녹음 올리기',
	'POST /api/imports': '녹음 가져오기',
	'POST /api/imports/hf': '공개 데이터셋 가져오기',
	'PUT /api/clips/{clip_id}/speaker': '화자 바꾸기',
	'POST /api/rulebooks': '규칙서 새 버전',
	'POST /api/datasets': '데이터셋 만들기',
	'POST /api/evalsets': '평가셋 만들기',
	'POST /api/evalsets/{name}/open-test': 'test 열기',
	'POST /api/serve/start': '서빙 시작',
	'POST /api/serve/stop': '서빙 끄기',
	'POST /api/terms': '용어 더하기',
	'DELETE /api/terms/{term}': '용어 지우기',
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
