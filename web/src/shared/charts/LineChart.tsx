import './LineChart.css';

import { Bullet, Circle, type Color, color, Legend, Root, Tooltip } from '@amcharts/amcharts5';
import koKR from '@amcharts/amcharts5/locales/ko_KR';
import AnimatedTheme from '@amcharts/amcharts5/themes/Animated';
import ResponsiveTheme from '@amcharts/amcharts5/themes/ResponsiveMax';
import {
	type AxisRenderer,
	AxisRendererX,
	AxisRendererY,
	LineSeries,
	ValueAxis,
	XYChart,
	XYCursor,
} from '@amcharts/amcharts5/xy';
import { type ReactElement, useEffect, useRef } from 'react';

import { lang, t } from '../i18n';
import { cssVar } from '../lib/cssVar';

export interface ChartPoint
{
	x: number;
	y: number;
}

/** 차트에 그릴 선 하나의 모양이에요. */
export interface LineSpec
{
	name: string;
	/** line = 이어진 선, dots = 점만 (에폭마다 한 번 재는 값처럼 드문 값). */
	kind: 'line' | 'dots';
	/** 색을 정하는 tokens.css 변수 이름 ('--color-primary'). */
	color: string;
	/** 값 축 위치. 단위가 다른 값은 반대쪽 축에 놓아요. */
	axis: 'left' | 'right';
	/** amCharts 숫자 형식 ('#.000', '#.0%'). */
	format: string;
}

interface Chart
{
	root: Root;
	xAxis: Axis;
	lines: LineSeries[];
}

function tokenColor(name: string): Color
{
	return color(cssVar(name));
}

type Axis = ValueAxis<AxisRenderer>;

function addAxis(root: Root, chart: XYChart, spec: LineSpec, left?: Axis): Axis
{
	const renderer = AxisRendererY.new(root, { opposite: spec.axis === 'right' });
	renderer.labels.template.set('fill', tokenColor(spec.color));
	const axis = chart.yAxes.push(ValueAxis.new(root, { renderer, numberFormat: spec.format }));
	if (left)
	{
		// 오른쪽 축은 눈금선을 왼쪽 축에 맞추고 자기 눈금선은 숨겨요 (선이 두 겹으로 보이지 않게)
		renderer.grid.template.set('forceHidden', true);
		axis.set('syncWithAxis', left);
	}
	return axis;
}

function addLine(root: Root, chart: XYChart, axes: [Axis, Axis], spec: LineSpec): LineSeries
{
	const fill = tokenColor(spec.color);
	const [xAxis, yAxis] = axes;
	const line = chart.series.push(LineSeries.new(root, {
		name: spec.name,
		xAxis,
		yAxis,
		valueXField: 'x',
		valueYField: 'y',
		stroke: fill,
		fill,
		tooltip: Tooltip.new(root, { labelText: `{name} {valueY.formatNumber('${spec.format}')}` }),
	}));
	line.strokes.template.setAll({ strokeWidth: 2, visible: spec.kind === 'line' });
	if (spec.kind === 'dots')
	{
		line.bullets.push((bulletRoot) => Bullet.new(bulletRoot, {
			sprite: Circle.new(bulletRoot, { radius: 5, fill }),
		}));
	}
	return line;
}

function buildChart(element: HTMLDivElement, specs: readonly LineSpec[]): Chart
{
	const root = Root.new(element, { fontFamily: cssVar('--font-sans'), fontSize: 12 });
	root.setThemes([AnimatedTheme.new(root), ResponsiveTheme.new(root)]);
	if (lang === 'ko')
	{
		root.locale = koKR;
	}
	root.interfaceColors.setAll({
		grid: tokenColor('--color-border'),
		text: tokenColor('--color-text-tertiary'),
	});
	const chart = root.container.children.push(XYChart.new(root, {
		panX: false,
		panY: false,
		wheelX: 'none',
		wheelY: 'none',
		layout: root.verticalLayout,
		paddingLeft: 0,
		paddingRight: 0,
	}));
	const xAxis = chart.xAxes.push(ValueAxis.new(root, {
		min: 0,
		strictMinMax: true,
		numberFormat: '#,###',
		renderer: AxisRendererX.new(root, { minGridDistance: 70 }),
	}));
	const yAxes = new Map<LineSpec['axis'], Axis>();
	const lines = specs.map((spec) =>
	{
		const yAxis = yAxes.get(spec.axis) ?? addAxis(root, chart, spec, yAxes.get('left'));
		yAxes.set(spec.axis, yAxis);
		return addLine(root, chart, [xAxis, yAxis], spec);
	});
	const cursor = chart.set('cursor', XYCursor.new(root, { behavior: 'none', xAxis }));
	cursor.lineY.set('visible', false);
	const legend = chart.children.unshift(Legend.new(root, { paddingBottom: 12 }));
	legend.data.setAll(chart.series.values);
	return { root, xAxis, lines };
}

export interface LineChartProps
{
	/** 그릴 선들. 모듈 상수처럼 바뀌지 않는 배열을 넘겨요. 바뀌면 차트를 새로 만들어요. */
	specs: readonly LineSpec[];
	/** specs 와 같은 순서의 점 목록. 바뀌면 차트는 두고 값만 바꿔요. */
	data: readonly (readonly ChartPoint[])[];
	/** x 축 끝 (예: 전체 스텝 수). */
	maxX: number;
	/** 화면 읽기 프로그램이 읽는 차트 설명. */
	label: string;
}

/** amCharts 로 그린 선 그래프예요. 색 · 글꼴은 tokens.css 에서 읽어요. 값이 없으면 자리만 보여줘요. */
export function LineChart({ specs, data, maxX, label }: LineChartProps): ReactElement
{
	const box = useRef<HTMLDivElement>(null);
	const chart = useRef<Chart | null>(null);

	useEffect(() =>
	{
		if (!box.current)
		{
			return undefined;
		}
		const built = buildChart(box.current, specs);
		chart.current = built;
		return () =>
		{
			built.root.dispose();
			chart.current = null;
		};
	}, [specs]);

	useEffect(() =>
	{
		const current = chart.current;
		if (current)
		{
			current.xAxis.set('max', Math.max(maxX, 1));
			current.lines.forEach((line, index) => line.data.setAll([...(data[index] ?? [])]));
		}
	}, [data, maxX]);

	const empty = data.every((points) => points.length === 0);
	return (
		<figure className="line-chart">
			<figcaption className="sr-only">{label}</figcaption>
			<div ref={box} className="line-chart__plot" />
			{empty && <p className="line-chart__empty muted">{t('[측정 후 표시]', '[shown once measured]')}</p>}
		</figure>
	);
}
