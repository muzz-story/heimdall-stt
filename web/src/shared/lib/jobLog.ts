// 작업 로그(logs/jobs/<번호>.log)에서 사람이 볼 줄을 고르는 규칙이에요. 학습 · 채점 · 가져오기 작업이 같이 써요.

/** 진행 막대(tqdm) 줄이면 막대 이름을, 아니면 null 을 돌려줘요: "Loading weights:  40%|…" → "Loading weights". */
function barName(line: string): string | null
{
	return /^(.*?):\s*\d+%\|/.exec(line)?.[1] ?? null;
}

/**
 * 작업 로그에서 사람이 볼 줄만 남겨요.
 * 진행 JSON 줄({"step": …})은 진행 막대 · 그래프로 보여서 빼고, 같은 진행 막대가 이어지면 마지막 것만 둬요.
 * 마지막 줄이 "지금 하는 일" 이에요.
 * @param lines 로그의 마지막 줄들 (`GET /api/jobs/<id>/log`).
 */
export function logLines(lines: readonly string[]): string[]
{
	const kept: string[] = [];
	for (const raw of lines)
	{
		const line = raw.trimEnd();
		if (!line.trim() || line.startsWith('{"step"'))
		{
			continue;
		}
		const bar = barName(line);
		if (bar !== null && barName(kept.at(-1) ?? '') === bar)
		{
			kept.pop();
		}
		kept.push(line);
	}
	return kept;
}
