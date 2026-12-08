import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import Alert from "../../../components/Alert.jsx";
import Button from "../../../components/Button.jsx";
import Card from "../../../components/Card.jsx";
import ErrorState from "../../../components/ErrorState.jsx";
import Input from "../../../components/Input.jsx";
import Loader from "../../../components/Loader.jsx";
import MetricCard from "../../../components/MetricCard.jsx";
import PageHeader from "../../../components/PageHeader.jsx";
import { ResponsiveTable, Table, TableBody, TableCell, TableEmpty, TableHead, TableHeader, TableRow } from "../../../components/Table.jsx";
import StatusBadge from "../../../components/StatusBadge.jsx";
import Select from "../../../components/Select.jsx";
import { RevenueTrendChart } from "../../../components/analytics/Charts.jsx";
import { getPlatformBillingActivity, getPlatformBillingPayments, getPlatformBillingSummary } from "../../../services/platformAdminService.js";
import { formatMinor, getBillingDateRange, statusCount, statusLabel } from "./billingReport.js";

const number = (value) => Number(value || 0).toLocaleString();
const dateLabel = (value) => value ? new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(value)) : "—";
const pageSize = 25;

export default function AdminBilling({ token }) {
  const defaultRange = getBillingDateRange("this_month");
  const [preset, setPreset] = useState("this_month");
  const [draftRange, setDraftRange] = useState(defaultRange);
  const initialFilters = { ...defaultRange, status: "", plan: "", tenant: "", search: "", sort: "created_at", direction: "desc" };
  const [filters, setFilters] = useState(initialFilters);
  const [draftFilters, setDraftFilters] = useState(initialFilters);
  const [paymentPage, setPaymentPage] = useState(1);
  const [activityPage, setActivityPage] = useState(1);
  const [summary, setSummary] = useState(null);
  const [payments, setPayments] = useState(null);
  const [activity, setActivity] = useState(null);
  const [currency, setCurrency] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true); setError("");
    const dateFilter = { from: filters.from, to: filters.to };
    const paymentFilters = { ...dateFilter, page: String(paymentPage), page_size: String(pageSize), status: filters.status, plan: filters.plan, tenant: filters.tenant, search: filters.search, sort: filters.sort, direction: filters.direction };
    const activityFilters = { ...dateFilter, page: String(activityPage), page_size: String(pageSize), search: filters.tenant || filters.search };
    try {
      const [summaryResponse, paymentResponse, activityResponse] = await Promise.all([
        getPlatformBillingSummary(token, dateFilter),
        getPlatformBillingPayments(token, paymentFilters),
        getPlatformBillingActivity(token, activityFilters),
      ]);
      setSummary(summaryResponse.data); setPayments(paymentResponse.data); setActivity(activityResponse.data);
      const availableCurrencies = (summaryResponse.data.captured_revenue_by_currency || []).map((row) => row.currency);
      setCurrency((current) => availableCurrencies.includes(current) ? current : availableCurrencies[0] || "");
    } catch (exception) { setError(exception.message || "Unable to load financial reporting."); }
    finally { setLoading(false); }
  }, [token, filters, paymentPage, activityPage]);

  useEffect(() => { load(); }, [load]);

  const applyPreset = (value) => {
    setPreset(value);
    const range = getBillingDateRange(value);
    if (range) setDraftRange(range);
  };
  const applyFilters = (event) => {
    event.preventDefault();
    setFilters((current) => ({ ...current, ...draftRange, status: draftFilters.status, plan: draftFilters.plan, tenant: draftFilters.tenant, search: draftFilters.search }));
    setPaymentPage(1); setActivityPage(1);
  };
  const changeFilter = (key, value) => setDraftFilters((current) => ({ ...current, [key]: value }));
  const sortBy = (sort) => { setFilters((current) => ({ ...current, sort, direction: current.sort === sort && current.direction === "desc" ? "asc" : "desc" })); setPaymentPage(1); };

  const currencies = summary?.captured_revenue_by_currency || [];
  const monthByCurrency = useMemo(() => ({
    current: summary?.current_month_revenue_by_currency || [],
    previous: summary?.previous_month_revenue_by_currency || [],
  }), [summary]);

  if (loading && !summary) return <><PageHeader title="Financial management" description="Bookdine recorded subscription payments and activity." /><Loader variant="section" label="Loading financial data…" /></>;
  if (error && !summary) return <><PageHeader title="Financial management" description="Bookdine recorded subscription payments and activity." /><ErrorState title="Financial data could not be loaded" description={error} onRetry={load} /></>;

  return <div className="space-y-5">
    <PageHeader title="Financial management" description="Bookdine recorded payment data. These reports reflect records stored by Bookdine, not Razorpay’s complete financial ledger." action={<Button variant="secondary" onClick={load} isLoading={loading}>Refresh</Button>} />
    {error ? <Alert variant="error">{error}<Button className="ml-2" size="sm" variant="secondary" onClick={load}>Retry</Button></Alert> : null}

    <form onSubmit={applyFilters} className="grid gap-3 rounded-card border border-border bg-surface p-4 sm:grid-cols-2 lg:grid-cols-[minmax(10rem,1fr)_minmax(9rem,1fr)_minmax(9rem,1fr)_auto] lg:items-end">
      <Select label="Date range" value={preset} onChange={(event) => applyPreset(event.target.value)}><option value="today">Today</option><option value="7d">Last 7 days</option><option value="this_month">This month</option><option value="previous_month">Previous month</option><option value="30d">Last 30 days</option><option value="custom">Custom range</option></Select>
      <Input label="From" type="date" value={draftRange.from} onChange={(event) => { setPreset("custom"); setDraftRange((current) => ({ ...current, from: event.target.value })); }} />
      <Input label="To" type="date" value={draftRange.to} onChange={(event) => { setPreset("custom"); setDraftRange((current) => ({ ...current, to: event.target.value })); }} />
      <Button type="submit" isLoading={loading}>Apply range</Button>
    </form>

    <section aria-label="Financial summary" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <MetricCard label="Captured revenue · selected range" value={currencies.length ? currencies.map((row) => formatMinor(row.amount_minor, row.currency)).join(" · ") : "—"} trend={`${number(summary?.successful_payment_count)} successful payments`} loading={loading} />
      <MetricCard label="Failed payments" value={number(summary?.failed_payment_count)} trend="No automatic subscription changes" loading={loading} />
      <MetricCard label="Pending payments" value={number(summary?.pending_payment_count)} trend="Created, pending, and authorized" loading={loading} />
      <MetricCard label="Payment count" value={number(summary?.successful_payment_count)} trend="Captured payments in selected range" loading={loading} />
    </section>
    <Card title="Monthly recorded revenue" description="Captured payments grouped by their recorded currency.">
      <div className="grid gap-4 sm:grid-cols-2">{[...new Set([...monthByCurrency.current, ...monthByCurrency.previous].map((row) => row.currency))].map((code) => {
        const current = monthByCurrency.current.find((row) => row.currency === code);
        const previous = monthByCurrency.previous.find((row) => row.currency === code);
        return <div key={code} className="rounded-control bg-surface-muted p-4"><p className="text-sm font-medium">{code}</p><p className="mt-2 text-sm">This month: <strong>{formatMinor(current?.amount_minor, code)}</strong> · {number(current?.payment_count)} payments</p><p className="mt-1 text-sm text-text-secondary">Previous month: {formatMinor(previous?.amount_minor, code)} · {number(previous?.payment_count)} payments</p></div>;
      })}{!monthByCurrency.current.length && !monthByCurrency.previous.length ? <p className="text-sm text-text-secondary">No captured payments recorded this month or last month.</p> : null}</div>
    </Card>

    <section aria-label="Subscription overview" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {["active", "trialing", "past_due", "cancelled", "expired", "suspended"].map((status) => <MetricCard key={status} label={`${statusLabel(status)} subscriptions`} value={number(statusCount(summary?.subscription_status_breakdown, status))} loading={loading} />)}
    </section>

    <div className="grid min-w-0 gap-5 xl:grid-cols-[minmax(0,1.4fr)_minmax(18rem,0.8fr)]">
      <Card title="Captured revenue trend" description="Revenue includes captured payments only; currency totals are never combined.">
        {currency ? <><div className="mb-3 max-w-xs"><Select label="Chart currency" value={currency} onChange={(event) => setCurrency(event.target.value)}>{currencies.map((row) => <option key={row.currency} value={row.currency}>{row.currency}</option>)}</Select></div><RevenueTrendChart rows={summary?.revenue_trend || []} currency={currency} from={filters.from} to={filters.to} /></> : <p className="text-sm text-text-secondary">No captured revenue in this date range.</p>}
      </Card>
      <Card title="Subscriptions by plan" description="Tenants and active subscriptions use each tenant’s latest subscription record. Revenue is from captured payments in the selected range.">
        {summary?.plan_breakdown?.length ? <div className="space-y-3">{summary.plan_breakdown.map((row) => <div key={row.slug} className="rounded-control border border-border p-3"><div className="flex items-center justify-between gap-3"><strong>{row.plan}</strong><span className="text-xs text-text-secondary">{number(row.tenant_count)} tenants</span></div><p className="mt-1 text-sm text-text-secondary">{number(row.active_subscription_count)} active subscriptions</p><p className="mt-1 text-sm">Recorded revenue: {(row.revenue_by_currency || []).length ? row.revenue_by_currency.map((item) => formatMinor(item.amount_minor, item.currency)).join(" · ") : "No captured payments"}</p>{row.slug === "enterprise" ? <p className="mt-1 text-xs text-text-secondary">Custom Enterprise prices are not estimated.</p> : null}</div>)}</div> : <p className="text-sm text-text-secondary">No subscription plan records to show.</p>}
      </Card>
    </div>

    <Card title="Payment status breakdown" description="Only statuses present in the existing payment records are reported.">
      {summary?.payment_status_breakdown?.length ? <div className="flex flex-wrap gap-2">{summary.payment_status_breakdown.map((row) => <div key={row.status} className="flex items-center gap-2 rounded-control border border-border px-3 py-2 text-sm"><StatusBadge status={row.status} /><span className="tabular-nums">{number(row.count)}</span></div>)}</div> : <p className="text-sm text-text-secondary">No payment records in this date range.</p>}
    </Card>

    <Card title="Payment history" description="Filter, sort, and inspect recorded subscription payments.">
      <form onSubmit={applyFilters} className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-5 xl:items-end">
        <Select label="Payment status" value={draftFilters.status} onChange={(event) => changeFilter("status", event.target.value)}><option value="">All statuses</option>{(summary?.payment_status_breakdown || []).map((row) => <option key={row.status} value={row.status}>{statusLabel(row.status)}</option>)}</Select>
        <Select label="Plan" value={draftFilters.plan} onChange={(event) => changeFilter("plan", event.target.value)}><option value="">All plans</option>{(summary?.plan_breakdown || []).map((row) => <option key={row.slug} value={row.slug}>{row.plan}</option>)}</Select>
        <Input label="Restaurant slug" value={draftFilters.tenant} onChange={(event) => changeFilter("tenant", event.target.value)} placeholder="Filter by restaurant" />
        <Input label="Search" value={draftFilters.search} onChange={(event) => changeFilter("search", event.target.value)} placeholder="Restaurant or payment reference" />
        <Button type="submit" isLoading={loading}>Apply filters</Button>
      </form>
      <ResponsiveTable>
        <Table>
          <TableHeader><TableRow><TableHead><SortButton onClick={() => sortBy("created_at")}>Date</SortButton></TableHead><TableHead>Restaurant</TableHead><TableHead>Plan / interval</TableHead><TableHead><SortButton onClick={() => sortBy("amount_minor")}>Amount</SortButton></TableHead><TableHead><SortButton onClick={() => sortBy("status")}>Status</SortButton></TableHead><TableHead>Order reference</TableHead><TableHead>Payment reference</TableHead><TableHead>Subscription</TableHead></TableRow></TableHeader>
          <TableBody>{payments?.items?.length ? payments.items.map((item, index) => <TableRow key={`${item.order_reference || item.payment_reference || "payment"}-${index}`}>
            <TableCell>{dateLabel(item.date)}</TableCell><TableCell><Link className="font-medium text-brand-800 hover:underline" to={`/platform-admin/subscriptions/${encodeURIComponent(item.restaurant_slug || "")}`}>{item.restaurant}</Link></TableCell><TableCell>{item.plan}<span className="block text-xs text-text-secondary">{statusLabel(item.billing_interval)}</span></TableCell><TableCell className="whitespace-nowrap">{formatMinor(item.amount_minor, item.currency)}</TableCell><TableCell><StatusBadge status={item.status} /></TableCell><TableCell className="max-w-48 break-all font-mono text-xs">{item.order_reference || "—"}</TableCell><TableCell className="max-w-48 break-all font-mono text-xs">{item.payment_reference || "—"}</TableCell><TableCell><StatusBadge status={item.current_subscription_status} /></TableCell>
          </TableRow>) : <TableEmpty colSpan={8}>No payments match these filters.</TableEmpty>}</TableBody>
        </Table>
      </ResponsiveTable>
      <Pagination page={payments?.pagination?.page || paymentPage} totalPages={payments?.pagination?.total_pages || 0} onChange={setPaymentPage} />
    </Card>

    <Card title="Subscription activity" description="Existing subscription audit events with tenant and before/after context.">
      {activity?.items?.length ? <ul className="divide-y divide-border">{activity.items.map((item, index) => <li key={`${item.timestamp}-${index}`} className="grid gap-2 py-3 sm:grid-cols-[minmax(9rem,0.8fr)_minmax(12rem,1fr)_minmax(0,2fr)]"><div className="text-xs text-text-secondary">{dateLabel(item.timestamp)}</div><Link className="text-sm font-medium text-brand-800 hover:underline" to={`/platform-admin/subscriptions/${encodeURIComponent(item.restaurant_slug || "")}`}>{item.restaurant}</Link><div className="text-sm"><strong className="capitalize">{String(item.action).replaceAll(".", " ")}</strong><span className="ml-2 text-text-secondary">{[item.previous?.status && `was ${statusLabel(item.previous.status)}`, item.current?.status && `now ${statusLabel(item.current.status)}`, item.current?.plan && `plan ${item.current.plan}`].filter(Boolean).join(" · ")}</span></div></li>)}</ul> : <p className="text-sm text-text-secondary">No subscription activity in this date range.</p>}
      <Pagination page={activity?.pagination?.page || activityPage} totalPages={activity?.pagination?.total_pages || 0} onChange={setActivityPage} />
    </Card>
  </div>;
}

function SortButton({ children, onClick }) { return <button type="button" className="hover:text-brand-800 focus-visible:outline-none focus-visible:underline" onClick={onClick}>{children} <span aria-hidden="true">↕</span></button>; }
function Pagination({ page, totalPages, onChange }) { return totalPages > 1 ? <div className="mt-4 flex items-center justify-between gap-3 text-sm"><span>Page {page} of {totalPages}</span><div className="flex gap-2"><Button size="sm" variant="secondary" disabled={page <= 1} onClick={() => onChange(page - 1)}>Previous</Button><Button size="sm" variant="secondary" disabled={page >= totalPages} onClick={() => onChange(page + 1)}>Next</Button></div></div> : null; }
