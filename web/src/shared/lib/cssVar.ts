/** tokens.css 의 CSS 변수 값을 읽어요. 캔버스 · 차트처럼 CSS 가 닿지 않는 곳에 색과 글꼴을 줄 때 써요. */
export function cssVar(name: string): string
{
	return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}
