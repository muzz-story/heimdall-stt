import './LogBox.css';

import { type ReactElement, useEffect, useRef } from 'react';

import { t } from '../../i18n';
import { CodeBlock } from '../CodeBlock/CodeBlock';

/** 한 번에 보여주는 줄 수예요. 전체는 logs/jobs/<번호>.log 에 있어요. */
const SHOW = 120;

/** 작업 로그 마지막 줄들을 어두운 상자에 보여줘요. 새 줄이 오면 맨 아래로 내려가요. */
export function LogBox({ lines }: { lines: readonly string[] }): ReactElement
{
	const box = useRef<HTMLDivElement>(null);
	const text = lines.slice(-SHOW).join('\n');
	useEffect(() =>
	{
		box.current?.scrollTo({ top: box.current.scrollHeight });
	}, [text]);
	return (
		<div ref={box} className="log-box">
			<CodeBlock>{text || t('아직 로그가 없어요.', 'No log yet.')}</CodeBlock>
		</div>
	);
}
