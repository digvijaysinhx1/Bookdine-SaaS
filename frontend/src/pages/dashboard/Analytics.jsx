import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "../../hooks/useAuth.js";
import { getAnalyticsOverview } from "../../services/analyticsService.js";
import Alert from "../../components/Alert.jsx";
import Button from "../../components/Button.jsx";
import Card from "../../components/Card.jsx";
import Input from "../../components/Input.jsx";
import MetricCard from "../../components/MetricCard.jsx";
import PageContainer from "../../components/PageContainer.jsx";
import PageHeader from "../../components/PageHeader.jsx";
import ChartPanel from "../../components/analytics/ChartPanel.jsx";
import { CountBarChart, DonutChart, TrendChart } from "../../components/analytics/Charts.jsx";
import { formatChartNumber } from "../../components/analytics/chartTheme.js";

const PRESETS = [
  ["today", "Today"],
  ["last7", "Last 7 days"],
  ["last30", "Last 30 days"],
  ["thisMonth", "This month"],
  ["previousMonth", "Previous month"],
];
const STATUS_KEYS = ["pending", "confirmed", "completed", "seated", "cancelled", "no_show"];
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

const hasValues = (rows, key) => rows.some((row) => Number(row[key] || 0) > 0);

const customRangeError = ({ start_date, end_date }) => {
  if (!start_date || !end_date) return "Choose both a start date and an end date.";
  if (start_date > end_date) return "The start date must be on or before the end date.";
  const days = (Date.parse(`${end_date}T00:00:00Z`) - Date.parse(`${start_date}T00:00:00Z`)) / 86400000 + 1;
  if (days > 366) return "Choose a date range of 366 days or fewer.";
  return "";
};

export default function Analytics() {
  const { accessToken } = useAuth();
  const [preset, setPreset] = useState("last30");
  const [appliedFilter, setAppliedFilter] = useState({ range: "last30" });
  const [dates, setDates] = useState({ start_date: "", end_date: "" });
  const [rangeError, setRangeError] = useState("");
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const requestSequence = useRef(0);
  const [granularity, setGranularity] = useState("daily");

  const load = useCallback(async (filter = appliedFilter) => {
    const sequence = ++requestSequence.current;
    setLoading(true);
    setError("");
    setData(null);
    try {
      const result = await getAnalyticsOverview(accessToken, filter);
      if (sequence === requestSequence.current) setData(result);
    } catch (err) {
      if (sequence === requestSequence.current) setError(err.message || "Unable to load analytics.");
    } finally {
      if (sequence === requestSequence.current) setLoading(false);
    }
  }, [accessToken, appliedFilter]);

  useEffect(() => {
    load(appliedFilter);
    return () => { requestSequence.current += 1; };
  }, [appliedFilter, load]);

  const changePreset = (value) => {
    setPreset(value);
    setRangeError("");
    if (value !== "custom") {
      setDates({ start_date: "", end_date: "" });
      setAppliedFilter({ range: value });
    }
  };

  const applyCustom = (event) => {
    event.preventDefault();
    const validationMessage = customRangeError(dates);
    if (validationMessage) {
      setRangeError(validationMessage);
      return;
    }
    setRangeError("");
    setPreset("custom");
    setAppliedFilter({ range: "custom", ...dates });
  };

  const overview = useMemo(() => data?.overview || {}, [data]);
  const trends = useMemo(() => {
    if (!data) return [];
    if (granularity === "weekly") return (data.weekly_trends || []).map((row) => ({ date: row.week, total: row.total }));
    if (granularity === "monthly") return (data.monthly_trends || []).map((row) => ({ date: row.month, total: row.total }));
    return data.trends || [];
  }, [data, granularity]);
  const trendLabel = granularity === "daily" ? "days" : granularity === "weekly" ? "weeks" : "months";

  const statusRows = useMemo(() => {
    if (!data) return [];
    const returned = new Map((data.statuses || []).map((row) => [row.status, Number(row.total || 0)]));
    const knownRows = STATUS_KEYS.map((status) => ({ label: status, value: returned.get(status) ?? Number(overview[status] || 0) }));
    const otherRows = (data.statuses || []).filter((row) => !STATUS_KEYS.includes(row.status)).map((row) => ({ label: row.status, value: Number(row.total || 0) }));
    return [...knownRows, ...otherRows];
  }, [data, overview]);

  const hours = useMemo(() => Array.from({ length: 24 }, (_, hour) => ({
    label: `${String(hour).padStart(2, "0")}:00`,
    value: data?.hours?.find((row) => Number(row.hour) === hour)?.total || 0,
  })), [data]);
  const weekdays = useMemo(() => WEEKDAYS.map((label, index) => ({
    label,
    value: data?.weekdays?.find((row) => Number(row.weekday) === index + 1)?.total || 0,
  })), [data]);
  const sources = useMemo(() => (data?.sources || []).map((row) => ({ label: row.source, value: row.total })), [data]);
  const partySizes = useMemo(() => (data?.party_sizes || []).map((row) => ({ label: `${row.party_size} ${Number(row.party_size) === 1 ? "guest" : "guests"}`, value: row.total })), [data]);
  const rangeDescription = data?.range ? `${data.range.start_date} – ${data.range.end_date} · ${data.range.timezone}` : "";

  return (
    <PageContainer className="space-y-6">
      <PageHeader
        title="Analytics"
        description="Understand reservation activity, demand patterns, and guest behavior."
        action={rangeDescription ? <p className="max-w-full break-words text-xs text-text-secondary sm:text-right">{rangeDescription}</p> : null}
      />

      <Card title="Reporting period" description="Choose a preset or define a custom date range.">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Analytics date range">
          {PRESETS.map(([value, label]) => (
            <Button key={value} type="button" size="sm" variant={preset === value ? "primary" : "secondary"} className={preset === value ? "bg-green-800 hover:bg-green-900" : ""} aria-pressed={preset === value} onClick={() => changePreset(value)}>{label}</Button>
          ))}
          <Button type="button" size="sm" variant={preset === "custom" ? "primary" : "secondary"} className={preset === "custom" ? "bg-green-800 hover:bg-green-900" : ""} aria-pressed={preset === "custom"} onClick={() => { setPreset("custom"); setRangeError(""); }}>Custom</Button>
        </div>
        {preset === "custom" ? (
          <form onSubmit={applyCustom} className="mt-4 space-y-3">
            <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end">
              <Input id="analytics-start-date" label="From" type="date" required max={dates.end_date || undefined} value={dates.start_date} onChange={(event) => { setDates((current) => ({ ...current, start_date: event.target.value })); setRangeError(""); }} />
              <Input id="analytics-end-date" label="To" type="date" required min={dates.start_date || undefined} value={dates.end_date} onChange={(event) => { setDates((current) => ({ ...current, end_date: event.target.value })); setRangeError(""); }} />
              <Button type="submit" className="w-full bg-green-800 hover:bg-green-900 sm:w-auto">Apply range</Button>
            </div>
            {rangeError ? <Alert variant="error">{rangeError}</Alert> : null}
          </form>
        ) : null}
      </Card>

      {data && !loading && !error && Number(overview.total || 0) === 0 ? (
        <Alert variant="info" title="No reservations in this period">Choose another reporting period to see reservation activity.</Alert>
      ) : null}
      {data?.advanced_analytics === false ? <Alert variant="info" title="Advanced analytics not included">Detailed trends and reservation breakdowns are available on plans with advanced analytics.</Alert> : null}

      <section aria-labelledby="analytics-overview-heading" className="space-y-3">
        <h2 id="analytics-overview-heading" className="text-lg font-semibold">Overview</h2>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <MetricCard label="Reservations" value={error ? "—" : formatChartNumber(overview.total)} trend={error ? undefined : overview.growth_percent == null ? `${formatChartNumber(overview.previous_total)} in previous period` : `${overview.growth_percent >= 0 ? "+" : ""}${overview.growth_percent}% vs previous period`} loading={loading} />
          <MetricCard label="Guests booked" value={error ? "—" : formatChartNumber(overview.total_guests)} trend={error ? undefined : `Average party size ${overview.average_party_size || 0}`} loading={loading} />
          <MetricCard label="Cancellation rate" value={error ? "—" : `${overview.cancellation_rate || 0}%`} trend={error ? undefined : `Of ${formatChartNumber(overview.rate_denominator)} eligible reservations`} loading={loading} />
          <MetricCard label="No-show rate" value={error ? "—" : `${overview.no_show_rate || 0}%`} trend={error ? undefined : `Of ${formatChartNumber(overview.rate_denominator)} eligible reservations`} loading={loading} />
        </div>
      </section>

      {data?.advanced_analytics !== false ? <><section aria-labelledby="analytics-trends-heading" className="space-y-3">
        <h2 id="analytics-trends-heading" className="text-lg font-semibold">Trends</h2>
        <ChartPanel
          title="Reservation trend"
          description="Reservations created during the selected period."
          loading={loading}
          error={error}
          onRetry={() => load(appliedFilter)}
          empty={Boolean(data) && !hasValues(trends, "total")}
          actions={<div className="flex flex-wrap gap-1" role="group" aria-label="Trend interval">{["daily", "weekly", "monthly"].map((value) => <Button key={value} type="button" size="sm" variant={granularity === value ? "primary" : "ghost"} className={granularity === value ? "bg-green-800 hover:bg-green-900" : ""} aria-pressed={granularity === value} onClick={() => setGranularity(value)}>{value}</Button>)}</div>}
        >
          <TrendChart rows={trends} periodLabel={trendLabel} />
        </ChartPanel>
      </section>

      <section aria-labelledby="analytics-distribution-heading" className="space-y-3">
        <h2 id="analytics-distribution-heading" className="text-lg font-semibold">Distribution</h2>
        <div className="grid min-w-0 gap-4 xl:grid-cols-3">
          <ChartPanel title="Reservation status" description="Status of reservations created in this period." loading={loading} error={error} onRetry={() => load(appliedFilter)} empty={Boolean(data) && !hasValues(statusRows, "value")}>
            <DonutChart rows={statusRows} kind="status" />
          </ChartPanel>
          <ChartPanel title="Booking sources" description="Original source values returned by the analytics API." loading={loading} error={error} onRetry={() => load(appliedFilter)} empty={Boolean(data) && !hasValues(sources, "value")}>
            <DonutChart rows={sources} kind="source" />
          </ChartPanel>
          <ChartPanel title="Party sizes" description={`${formatChartNumber(data?.repeat_customer_count)} repeat customers identified by phone number.`} loading={loading} error={error} onRetry={() => load(appliedFilter)} empty={Boolean(data) && !hasValues(partySizes, "value")}>
            <CountBarChart rows={partySizes} unit="reservations" />
          </ChartPanel>
        </div>
      </section></> : null}

      <section aria-labelledby="analytics-peak-heading" className="space-y-3">
        <h2 id="analytics-peak-heading" className="text-lg font-semibold">Peak times</h2>
        <div className="grid min-w-0 gap-4 lg:grid-cols-2">
          <ChartPanel title="Peak booking hours" description="Reservation start time, shown in the restaurant’s configured timezone." loading={loading} error={error} onRetry={() => load(appliedFilter)} empty={Boolean(data) && !hasValues(hours, "value")}>
            <CountBarChart rows={hours} unit="reservations" />
          </ChartPanel>
          <ChartPanel title="Busiest weekdays" description="Reservation date by ISO weekday (Monday through Sunday)." loading={loading} error={error} onRetry={() => load(appliedFilter)} empty={Boolean(data) && !hasValues(weekdays, "value")}>
            <CountBarChart rows={weekdays} unit="reservations" />
          </ChartPanel>
        </div>
      </section>
    </PageContainer>
  );
}
