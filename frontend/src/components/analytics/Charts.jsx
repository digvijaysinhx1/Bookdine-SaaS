import { useId, useMemo } from "react";
import * as echarts from "echarts/core";
import { BarChart, LineChart, PieChart } from "echarts/charts";
import { AriaComponent, GridComponent, TooltipComponent } from "echarts/components";
import { CanvasRenderer } from "echarts/renderers";
import ReactEChartsCore from "echarts-for-react/lib/core";
import { baseChartOption, chartTheme, formatChartNumber, formatStatusLabel } from "./chartTheme.js";
import { buildRevenueBuckets } from "../../pages/platform-admin/components/billingReport.js";

echarts.use([BarChart, LineChart, PieChart, AriaComponent, GridComponent, TooltipComponent, CanvasRenderer]);

function EChart({ option, summary, height = 260 }) {
  const id = useId();
  return (
    <div className="min-w-0">
      <ReactEChartsCore
        echarts={echarts}
        option={option}
        notMerge
        lazyUpdate
        opts={{ renderer: "canvas" }}
        style={{ width: "100%", height }}
        className="min-w-0"
        role="img"
        aria-label={summary}
        aria-describedby={id}
      />
      <p id={id} className="mt-2 text-xs leading-5 text-text-secondary">{summary}</p>
    </div>
  );
}

const commonAxis = {
  axisLine: { lineStyle: { color: chartTheme.grid } },
  axisTick: { show: false },
  axisLabel: { color: chartTheme.muted, fontSize: 11, hideOverlap: true },
};

export function TrendChart({ rows, periodLabel }) {
  const values = useMemo(() => rows.map((row) => Number(row.total || 0)), [rows]);
  const total = values.reduce((sum, value) => sum + value, 0);
  const peakIndex = values.indexOf(Math.max(0, ...values));
  const peak = rows[peakIndex];
  const option = useMemo(() => ({
    ...baseChartOption,
    tooltip: { trigger: "axis", axisPointer: { type: "line" } },
    grid: { top: 18, left: 12, right: 18, bottom: 30, containLabel: true },
    xAxis: {
      type: "category",
      boundaryGap: false,
      data: rows.map((row) => row.date),
      ...commonAxis,
      axisLabel: { ...commonAxis.axisLabel, interval: "auto", formatter: (value) => String(value).slice(5) },
    },
    yAxis: { type: "value", min: 0, minInterval: 1, splitLine: { lineStyle: { color: chartTheme.grid } }, axisLabel: commonAxis.axisLabel },
    series: [{ name: "Reservations", type: "line", data: values, smooth: false, showSymbol: rows.length < 32, symbolSize: 6, itemStyle: { color: chartTheme.green }, lineStyle: { color: chartTheme.green, width: 3 }, areaStyle: { color: chartTheme.green, opacity: 0.12 } }],
  }), [rows, values]);
  if (total === 0) return null;
  return <EChart option={option} summary={`${formatChartNumber(total)} reservations across ${periodLabel}. Peak: ${peak?.date}, ${formatChartNumber(peak?.total)} reservations.`} height={270} />;
}

export function RevenueTrendChart({ rows = [], currency = "INR", from, to }) {
  const buckets = useMemo(() => buildRevenueBuckets(rows, currency, from, to), [rows, currency, from, to]);
  const { labels, values, unit } = useMemo(() => {
    return { labels: buckets.keys.map((key) => buckets.unit === "Monthly" ? key : key.slice(5)), values: buckets.values, unit: buckets.unit };
  }, [buckets]);
  const formatter = useMemo(() => new Intl.NumberFormat(undefined, { style: "currency", currency, maximumFractionDigits: 2 }), [currency]);
  const option = useMemo(() => ({
    ...baseChartOption,
    tooltip: { trigger: "axis", formatter: (items) => `${items?.[0]?.axisValueLabel || ""}<br/>${formatter.format(items?.[0]?.data || 0)}` },
    grid: { top: 18, left: 12, right: 18, bottom: 34, containLabel: true },
    xAxis: { type: "category", boundaryGap: false, data: labels, ...commonAxis, axisLabel: { ...commonAxis.axisLabel, hideOverlap: true } },
    yAxis: { type: "value", min: 0, axisLabel: { ...commonAxis.axisLabel, formatter: (value) => formatter.format(value) }, splitLine: { lineStyle: { color: chartTheme.grid } } },
    series: [{ name: "Captured revenue", type: "line", data: values, smooth: false, showSymbol: labels.length < 32, symbolSize: 5, itemStyle: { color: chartTheme.green }, lineStyle: { color: chartTheme.green, width: 3 }, areaStyle: { color: chartTheme.green, opacity: 0.12 } }],
  }), [formatter, labels, values]);
  return <EChart option={option} summary={`${unit} captured revenue in ${currency} from ${from} to ${to}.`} height={280} />;
}

export function DonutChart({ rows, kind = "source" }) {
  const normalized = useMemo(() => rows.map((row, index) => {
    const key = kind === "status" ? String(row.label) : String(row.label ?? "");
    return { key, label: kind === "status" ? formatStatusLabel(key) : String(row.label ?? ""), value: Number(row.value || 0), color: kind === "status" ? chartTheme.status[key] || chartTheme.palette[index % chartTheme.palette.length] : chartTheme.palette[index % chartTheme.palette.length] };
  }), [kind, rows]);
  const total = normalized.reduce((sum, row) => sum + row.value, 0);
  const option = useMemo(() => ({
    ...baseChartOption,
    tooltip: { trigger: "item" },
    color: normalized.map((row) => row.color),
    series: [{
      name: kind === "status" ? "Reservation status" : "Booking source",
      type: "pie",
      radius: ["48%", "76%"],
      center: ["50%", "50%"],
      avoidLabelOverlap: true,
      itemStyle: { borderColor: "#ffffff", borderWidth: 3 },
      label: { show: false },
      emphasis: { scale: true, scaleSize: 7 },
      data: normalized.map((row) => ({ name: row.label, value: row.value, itemStyle: { color: row.color } })),
    }],
  }), [kind, normalized]);
  if (total === 0) return null;
  return (
    <div className="grid min-w-0 gap-3 sm:grid-cols-[minmax(150px,0.8fr)_minmax(0,1.2fr)] sm:items-center">
      <EChart option={option} summary={`${formatChartNumber(total)} reservations across ${normalized.length} ${kind === "status" ? "statuses" : "booking sources"}.`} height={220} />
      <ul aria-label={kind === "status" ? "Reservation status values" : "Booking source values"} className="grid gap-x-4 gap-y-2 text-sm sm:grid-cols-1">
        {normalized.map((row, index) => (
          <li key={`${row.key}-${index}`} className="flex min-w-0 items-center justify-between gap-3 border-b border-border/70 pb-2 last:border-0">
            <span className="flex min-w-0 items-center gap-2">
              <span className="h-3 w-3 shrink-0 rounded-sm" style={{ backgroundColor: row.color }} aria-hidden="true" />
              <span className="truncate capitalize">{row.label}</span>
            </span>
            <span className="shrink-0 text-right tabular-nums text-text-secondary">{formatChartNumber(row.value)} · {Math.round((row.value / total) * 100)}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function CountBarChart({ rows, unit = "reservations" }) {
  const values = useMemo(() => rows.map((row) => Number(row.value || 0)), [rows]);
  const total = values.reduce((sum, value) => sum + value, 0);
  const peakIndex = values.indexOf(Math.max(0, ...values));
  const peak = rows[peakIndex];
  const dense = rows.length > 12;
  const option = useMemo(() => ({
    ...baseChartOption,
    tooltip: { trigger: "axis", axisPointer: { type: "shadow" } },
    grid: { top: 20, left: 10, right: 18, bottom: dense ? 58 : 38, containLabel: true },
    xAxis: { type: "category", data: rows.map((row) => row.label), ...commonAxis, axisLabel: { ...commonAxis.axisLabel, interval: dense ? 1 : 0, rotate: dense ? 38 : 0 } },
    yAxis: { type: "value", min: 0, minInterval: 1, splitLine: { lineStyle: { color: chartTheme.grid } }, axisLabel: commonAxis.axisLabel },
    series: [{ name: unit, type: "bar", data: values, barMaxWidth: 28, itemStyle: { color: chartTheme.green, borderRadius: [5, 5, 0, 0], decal: { symbol: "rect", dashArrayX: [1, 0], dashArrayY: [2, 3], rotation: -Math.PI / 4, color: "rgba(255,255,255,0.32)" } } }],
  }), [dense, rows, unit, values]);
  if (total === 0) return null;
  return <EChart option={option} summary={`${formatChartNumber(total)} ${unit} in total. Busiest: ${peak?.label}, ${formatChartNumber(peak?.value)}.`} height={dense ? 295 : 260} />;
}
