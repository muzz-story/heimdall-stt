import type { ReactElement } from 'react';

import type { Manual } from '../help/manual';

interface HelpPanelProps
{
	manual: Manual;
	onClose: () => void;
}

/** 지금 화면의 사용 설명 패널이에요 (상단바 "사용 설명" 으로 열고 닫아요). */
export function HelpPanel({ manual, onClose }: HelpPanelProps): ReactElement
{
	return (
		<aside className="help-panel" aria-label="사용 설명">
			<header className="help-panel__header">
				<div>
					<p className="help-panel__eyebrow">사용 설명</p>
					<h2 className="help-panel__title">{manual.title}</h2>
				</div>
				<button type="button" className="help-panel__close" onClick={onClose} aria-label="사용 설명 닫기">
					닫기
				</button>
			</header>
			<p className="help-panel__summary">{manual.summary}</p>
			<section aria-label="이렇게 써요">
				<h3>이렇게 써요</h3>
				<ol className="help-panel__steps">
					{manual.steps.map((step) => <li key={step}>{step}</li>)}
				</ol>
			</section>
			<section aria-label="알아 두면 좋아요">
				<h3>알아 두면 좋아요</h3>
				<ul className="help-panel__list">
					{manual.tips.map((tip) => <li key={tip}>{tip}</li>)}
				</ul>
			</section>
			{manual.cautions && (
				<section className="help-panel__cautions" aria-label="꼭 지켜요">
					<h3>꼭 지켜요</h3>
					<ul className="help-panel__list">
						{manual.cautions.map((caution) => <li key={caution}>{caution}</li>)}
					</ul>
				</section>
			)}
		</aside>
	);
}
