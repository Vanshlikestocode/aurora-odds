"use client";

import ReactEChartsCore from "echarts-for-react/lib/core";
import * as echarts from "echarts/core";
import { LineChart } from "echarts/charts";
import { GridComponent, MarkLineComponent, TooltipComponent } from "echarts/components";
import { SVGRenderer } from "echarts/renderers";
import { palette } from "@/lib/palette";

echarts.use([LineChart, GridComponent, MarkLineComponent, TooltipComponent, SVGRenderer]);

/** A magnetometer-style trace: one thin line, one baseline, tiny labels. */
export function Trace({ points, color, unit, zero, red, label }: {
  points: [number, number | null][]; color: "wind" | "aurora" | "you"; unit: string; zero?: boolean; red: boolean; label: string;
}) {
  const P = palette(red);
  const option = {
    animationDuration: 600,
    grid: { left: 34, right: 6, top: 6, bottom: 18 },
    tooltip: {
      trigger: "axis", backgroundColor: P.surface, borderColor: P.line, textStyle: { color: P.fg, fontSize: 12 },
      valueFormatter: (v: number | null) => (v == null ? "no data" : `${v} ${unit}`),
    },
    xAxis: {
      type: "time", axisLine: { lineStyle: { color: P.line } }, splitLine: { show: false },
      axisLabel: { color: P.muted, fontSize: 10, formatter: (v: number) => `${new Date(v).getUTCHours().toString().padStart(2, "0")}Z` },
      splitNumber: 3,
    },
    yAxis: {
      type: "value", scale: true, splitNumber: 2, axisLabel: { color: P.muted, fontSize: 10 }, splitLine: { lineStyle: { color: P.line } },
    },
    series: [{
      type: "line", data: points, showSymbol: false, connectNulls: false, lineStyle: { color: P[color], width: 1.5 }, itemStyle: { color: P[color] },
      markLine: zero ? { silent: true, symbol: "none", data: [{ yAxis: 0 }], lineStyle: { color: P.edge, type: [3, 3], width: 1 }, label: { show: false } } : undefined,
    }],
  };
  return (
    <div role="img" aria-label={label}>
      <ReactEChartsCore echarts={echarts} option={option} style={{ height: 96, width: "100%" }} opts={{ renderer: "svg" }} notMerge />
    </div>
  );
}
