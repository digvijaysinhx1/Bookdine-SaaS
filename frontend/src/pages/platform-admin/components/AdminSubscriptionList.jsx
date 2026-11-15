import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import Alert from "../../../components/Alert.jsx";
import Button from "../../../components/Button.jsx";
import Card from "../../../components/Card.jsx";
import EmptyState from "../../../components/EmptyState.jsx";
import ErrorState from "../../../components/ErrorState.jsx";
import Input from "../../../components/Input.jsx";
import Loader from "../../../components/Loader.jsx";
import PageContainer from "../../../components/PageContainer.jsx";
import PageHeader from "../../../components/PageHeader.jsx";
import Select from "../../../components/Select.jsx";
import StatusBadge from "../../../components/StatusBadge.jsx";
import { ResponsiveTable, Table, TableBody, TableCell, TableEmpty, TableHead, TableHeader, TableRow } from "../../../components/Table.jsx";
import { listPlatformSubscriptions } from "../../../services/platformSubscriptionService.js";

const number = (value) => new Intl.NumberFormat("en-IN").format(value || 0);
const date = (value) => value ? new Intl.DateTimeFormat("en-IN", { dateStyle: "medium" }).format(new Date(value)) : "—";

export default function AdminSubscriptionList({ token }) {
  const [filters, setFilters] = useState({ search: "", plan: "", status: "", enterprise: false });
  const [draftSearch, setDraftSearch] = useState("");
  const [page, setPage] = useState(1);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const response = await listPlatformSubscriptions(token, { ...filters, enterprise: String(filters.enterprise), page: String(page), page_size: "25" });
      setResult(response.data);
    } catch (exception) { setError(exception.message || "Unable to load subscriptions."); }
    finally { setLoading(false); }
  }, [token, filters, page]);
  useEffect(() => { load(); }, [load]);

  const changeFilter = (key, value) => { setPage(1); setFilters((current) => ({ ...current, [key]: value })); };
  const search = (event) => { event.preventDefault(); changeFilter("search", draftSearch.trim()); };

  return <PageContainer className="space-y-5">
    <PageHeader title="Subscription management" description="Review each restaurant’s current plan, status, and usage." />
    <Card title="Find subscriptions" description="Search by restaurant name or public slug, then narrow the results.">
      <form onSubmit={search} className="grid gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(16rem,2fr)_1fr_1fr_auto_auto] xl:items-end">
        <Input label="Restaurant" value={draftSearch} onChange={(event) => setDraftSearch(event.target.value)} placeholder="Name or slug" />
        <Select label="Plan" value={filters.plan} onChange={(event) => changeFilter("plan", event.target.value)}><option value="">All plans</option><option value="starter">Starter</option><option value="growth">Growth</option><option value="enterprise">Enterprise</option></Select>
        <Select label="Status" value={filters.status} onChange={(event) => changeFilter("status", event.target.value)}><option value="">All statuses</option>{["trialing", "active", "past_due", "cancelled", "expired", "suspended"].map((status) => <option key={status} value={status}>{status.replaceAll("_", " ")}</option>)}</Select>
        <label className="flex min-h-10 items-center gap-2 text-sm text-text-primary"><input type="checkbox" checked={filters.enterprise} onChange={(event) => changeFilter("enterprise", event.target.checked)} />Enterprise only</label>
        <Button type="submit">Search</Button>
      </form>
    </Card>
    {error && result ? <Alert variant="error" title="Refresh failed">{error}</Alert> : null}
    {loading && !result ? <div className="flex min-h-52 items-center justify-center"><Loader label="Loading subscriptions…" /></div> : null}
    {error && !result ? <ErrorState title="Subscriptions could not be loaded" description={error} onRetry={load} /> : null}
    {result && !loading && result.items.length === 0 ? <EmptyState title="No subscriptions found" description="Try changing the search or filters." /> : null}
    {result && result.items.length > 0 ? <Card title={`${number(result.total)} restaurants`} description="Usage is supplied by Bookdine’s centralized entitlement service.">
      <ResponsiveTable><Table>
        <TableHeader><TableRow><TableHead>Restaurant</TableHead><TableHead>Plan</TableHead><TableHead>Status</TableHead><TableHead>Interval</TableHead><TableHead>Usage</TableHead><TableHead>Period</TableHead><TableHead>Updated</TableHead><TableHead><span className="sr-only">Actions</span></TableHead></TableRow></TableHeader>
        <TableBody>{result.items.map((item) => <TableRow key={item.restaurant.slug} interactive>
          <TableCell><p className="font-medium">{item.restaurant.name}</p><p className="text-xs text-text-secondary">{item.restaurant.slug}</p></TableCell>
          <TableCell><div>{item.subscription?.plan?.name || "Unassigned"}{item.subscription?.is_custom ? <p className="text-xs text-text-secondary">Custom plan</p> : null}</div></TableCell>
          <TableCell>{item.subscription ? <StatusBadge status={item.subscription.status} /> : "—"}</TableCell>
          <TableCell className="capitalize">{item.subscription?.billing_interval || "—"}</TableCell>
          <TableCell className="min-w-48 text-xs">{item.usage ? <><p>{number(item.usage.current.current_tables)} / {item.subscription?.is_custom && item.usage.limits.max_tables === 0 ? "Custom" : number(item.usage.limits.max_tables)} tables</p><p>{number(item.usage.current.current_staff)} / {item.subscription?.is_custom && item.usage.limits.max_staff === 0 ? "Custom" : number(item.usage.limits.max_staff)} staff</p><p>{number(item.usage.current.monthly_reservations)} / {item.subscription?.is_custom && item.usage.limits.max_monthly_reservations === 0 ? "Custom" : number(item.usage.limits.max_monthly_reservations)} reservations</p>{item.usage.over_limit?.length ? <p className="mt-1 font-medium text-amber-800">Over limit</p> : null}</> : <span className="text-text-secondary">Not available</span>}</TableCell>
          <TableCell className="whitespace-nowrap text-xs">{date(item.subscription?.current_period_start)} – {date(item.subscription?.current_period_end)}</TableCell>
          <TableCell className="whitespace-nowrap text-xs">{date(item.subscription?.updated_at)}</TableCell>
          <TableCell><Link className="font-medium text-brand-800 hover:underline" to={`/platform-admin/subscriptions/${encodeURIComponent(item.restaurant.slug)}`}>Manage</Link></TableCell>
        </TableRow>)}{loading ? <TableEmpty colSpan={8}>Refreshing…</TableEmpty> : null}</TableBody>
      </Table></ResponsiveTable>
      <div className="mt-4 flex items-center justify-between gap-3"><p className="text-sm text-text-secondary">Page {result.page} of {Math.max(1, result.total_pages)}</p><div className="flex gap-2"><Button variant="secondary" size="sm" disabled={page <= 1 || loading} onClick={() => setPage((current) => Math.max(1, current - 1))}>Previous</Button><Button variant="secondary" size="sm" disabled={page >= result.total_pages || loading} onClick={() => setPage((current) => current + 1)}>Next</Button></div></div>
    </Card> : null}
  </PageContainer>;
}
