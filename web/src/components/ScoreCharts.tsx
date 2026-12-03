"use client";

import ReactEChartsCore from "echarts-for-react/lib/core";
import * as echarts from "echarts/core";
import { HeatmapChart, LineChart, ScatterChart } from "echarts/charts";
import { GridComponent, LegendComponent, TooltipComponent, VisualMapComponent } from "echarts/components";
import { SVGRenderer } from "echarts/renderers";
import { useState } from "react";
import { NIGHT as P } from "@/lib/palette";
import type { Bin, KpRow, StormPoint } from "@/lib/scorecard";

echarts.use([LineChart, ScatterChart, HeatmapChart, GridComponent, LegendComponent, TooltipComponent, VisualMapComponent, SVGRenderer]);

const axis = (name: string, fmt?: (v: number) => string) => ({
  name, nameLocation: "middle" as const, nameGap: 32, nameTextStyle: { color: P.muted },
  axisLabel: { color: P.muted, formatter: fmt }, axisLine: { lineStyle: { color: P.edge } }, splitLine: { lineStyle: { color: P.line } },
});
const tooltip = { backgroundColor: P.surface, borderColor: P.line, textStyle: { color: P.fg } };
const legend = { top: 0, left: 0, textStyle: { color: P.muted, fontFamily: "inherit" } };
const pctf = (v: number) => `${Math.round(v * 100)}%`;

/** Reliability diagram for one Kp threshold. Tabs switch the threshold. */
export function Calibration({ rows }: { rows: KpRow[] }) {
  const ks = rows.filter((r) => r.head === "12h").map((r) => r.k);
  const [k, setK] = useState(5);
  const r = rows.find((x) => x.head === "12h" && x.k === k)!;
  const pts = (b: Bin[] | undefined) => (b ?? []).filter((x) => x.n >= 20).map((x) => [x.pred, x.obs, x.n]);
  const series = [
    { name: "Perfect", type: "line", data: [[0, 0], [1, 1]], symbol: "none", lineStyle: { color: P.faint, type: [4, 4], width: 1 }, silent: true },
    { name: "Aurora Odds", type: "line", data: pts(r.reliability.model), symbol: "circle", symbolSize: 8, lineStyle: { color: P.aurora, width: 2 }, itemStyle: { color: P.aurora } },
    { name: "NOAA, recalibrated", type: "line", data: pts(r.noaa_3day?.reliability_recalibrated), symbol: "diamond", symbolSize: 9, lineStyle: { color: P.you, width: 1.5, type: [6, 3] }, itemStyle: { color: P.you } },
    { name: "Kp-now climatology", type: "line", data: pts(r.reliability.climatology_persistence), symbol: "rect", symbolSize: 7, lineStyle: { color: P.cloud, width: 1.5, type: [2, 3] }, itemStyle: { color: P.cloud } },
  ];
  const option = {
    grid: { left: 56, right: 16, top: 56, bottom: 52 },
    legend: { ...legend, top: 0 },
    tooltip: {
      ...tooltip, trigger: "item",
      formatter: (p: { seriesName: string; value: number[] }) => `${p.seriesName}<br/>said ${pctf(p.value[0])}, happened ${pctf(p.value[1])}<br/>${(p.value[2] ?? 0).toLocaleString("en")} forecasts`,
    },
    xAxis: { type: "value", min: 0, max: 1, ...axis("what was forecast", pctf) },
    yAxis: { type: "value", min: 0, max: 1, ...axis("how often it happened", pctf), nameGap: 42 },
    series,
  };
  return (
    <div>
      <div role="tablist" aria-label="Kp threshold" className="flex flex-wrap gap-1">
        {ks.map((x) => (
          <button key={x} role="tab" aria-selected={x === k} onClick={() => setK(x)}
            className={`h-9 rounded-[var(--radius-chip)] border px-3 text-sm ${x === k ? "border-aurora text-aurora" : "border-line text-muted hover:text-fg"}`}>
            Kp {x}+
          </button>
        ))}
      </div>
      <div role="img" aria-label={`Calibration for Kp ${k} or more in the next 12 hours`} className="mt-3">
        <ReactEChartsCore echarts={echarts} option={option} notMerge style={{ height: 380, width: "100%" }} opts={{ renderer: "svg" }} />
      </div>
      <p className="text-sm text-muted">
        {r.events.toLocaleString("en")} of {r.n.toLocaleString("en")} hours were followed by Kp {k}+ within 12 hours. Points with fewer than 20 forecasts are hidden.
      </p>
    </div>
  );
}

/** A storm, hour by hour: measured Kp, our 3-hour chance of Kp 7+ and 8+, and NOAA's forecast Kp. */
export function StormChart({ series, label }: { series: StormPoint[]; label: string }) {
  const t = (p: StormPoint) => Date.parse(p.t);
  const option = {
    grid: { left: 48, right: 48, top: 76, bottom: 40 },
    legend: { ...legend },
    tooltip: { ...tooltip, trigger: "axis" },
    xAxis: { type: "time", axisLabel: { color: P.muted, formatter: (v: number) => `${new Date(v).getUTCDate()} ${new Date(v).getUTCHours().toString().padStart(2, "0")}Z` }, axisLine: { lineStyle: { color: P.edge } }, splitLine: { show: false } },
    yAxis: [
      { type: "value", min: 0, max: 9, interval: 3, ...axis("Kp"), nameGap: 28 },
      { type: "value", min: 0, max: 1, ...axis("chance", pctf), nameGap: 40, splitLine: { show: false } },
    ],
    series: [
      { name: "Highest Kp, next 3 h (measured)", type: "line", step: "end", data: series.map((p) => [t(p), p.kp_max3]), symbol: "none", lineStyle: { color: P.fg, width: 2 }, itemStyle: { color: P.fg } },
      { name: "NOAA forecast Kp", type: "line", step: "end", data: series.map((p) => [t(p), p.noaa_kp ?? null]), symbol: "none", lineStyle: { color: P.you, width: 1.5, type: [6, 3] }, itemStyle: { color: P.you } },
      { name: "Our chance of Kp 7+", type: "line", yAxisIndex: 1, data: series.map((p) => [t(p), p.p7]), symbol: "none", lineStyle: { color: P.aurora, width: 2 }, itemStyle: { color: P.aurora } },
      { name: "L1 model alone, Kp 7+", type: "line", yAxisIndex: 1, data: series.map((p) => [t(p), p.p7_l1]), symbol: "none", lineStyle: { color: P.wind, width: 1.5, type: [2, 3] }, itemStyle: { color: P.wind } },
      { name: "Our chance of Kp 8+", type: "line", yAxisIndex: 1, data: series.map((p) => [t(p), p.p8]), symbol: "none", lineStyle: { color: P.storm, width: 1.5 }, itemStyle: { color: P.storm } },
    ],
  };
  return (
    <div role="img" aria-label={`Storm timeline: ${label}`}>
      <ReactEChartsCore echarts={echarts} option={option} notMerge style={{ height: 340, width: "100%" }} opts={{ renderer: "svg" }} />
    </div>
  );
}

/** Where people actually saw it: share of reports that saw aurora, by Kp and magnetic latitude, with the two lines. */
export function BoundaryChart({ map, boundary }: { map: { kp: number; mlat: number; seen: number; n: number }[]; boundary: { kp: number; ours: number; view_line: number }[] }) {
  const option = {
    grid: { left: 56, right: 16, top: 48, bottom: 52 },
    legend: { ...legend, data: ["Our 50% line", "Kp map view line"] },
    tooltip: { ...tooltip, formatter: (p: { seriesName: string; value: number[] }) => p.seriesName === "reports" ? `Kp ${p.value[0]}, ${p.value[1]}° magnetic<br/>${pctf(p.value[2])} saw it (${p.value[3]} reports)` : `${p.seriesName}: Kp ${p.value[0]} → ${p.value[1].toFixed(1)}°` },
    xAxis: { type: "value", min: 0.5, max: 9.5, interval: 1, ...axis("Kp at the time of the report") },
    yAxis: { type: "value", min: 30, max: 72, ...axis("magnetic latitude (°)"), nameGap: 40 },
    visualMap: { show: false, dimension: 2, min: 0, max: 1, inRange: { color: [P.raised, "#2f5a4a", P.aurora] }, seriesIndex: 0 },
    series: [
      { name: "reports", type: "scatter", symbol: "rect", symbolSize: [22, 9], data: map.map((m) => [m.kp, m.mlat, m.seen, m.n]) },
      { name: "Our 50% line", type: "line", data: boundary.map((b) => [b.kp, b.ours]), symbol: "none", lineStyle: { color: P.aurora, width: 2 }, itemStyle: { color: P.aurora } },
      { name: "Kp map view line", type: "line", data: boundary.map((b) => [b.kp, b.view_line]), symbol: "none", lineStyle: { color: P.you, width: 2, type: [6, 3] }, itemStyle: { color: P.you } },
    ],
  };
  return (
    <div role="img" aria-label="Where people saw the aurora in 2024-2025, by Kp and magnetic latitude, with our boundary and the common view line">
      <ReactEChartsCore echarts={echarts} option={option} notMerge style={{ height: 420, width: "100%" }} opts={{ renderer: "svg" }} />
    </div>
  );
}
