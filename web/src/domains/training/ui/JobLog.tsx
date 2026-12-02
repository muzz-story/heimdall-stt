import type { ReactElement } from 'react';

import { t } from '@/shared/i18n';
import { Card, LogBox } from '@/shared/ui';

/** 학습 프로세스가 낸 로그예요 (모델 불러오기 · 데이터 · 채점 · 저장 · 경고 · 오류). */
export function JobLog({ lines, live }: { lines: string[]; live: boolean }): ReactElement
{
	const aside = <span className="muted">{live ? t('5초마다 다시 읽어요', 'Re-read every 5 s') : t('마지막 120줄', 'Last 120 lines')}</span>;
	return (
		<Card title={t('작업 로그', 'Job log')} aside={aside}>
			<p className="muted">{t('진행 줄(스텝 · 손실)은 위 그래프로 보여서 뺐어요.', 'Progress lines (steps, loss) are left out; the chart above shows them.')}</p>
			<LogBox lines={lines} />
		</Card>
	);
}
