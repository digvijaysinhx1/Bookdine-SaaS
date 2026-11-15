import { useCallback, useEffect, useState } from "react";
import { apiClient } from "../utils/apiClient.js";
import Button from "./Button.jsx";
import Card from "./Card.jsx";
import EmptyState from "./EmptyState.jsx";
import ErrorState from "./ErrorState.jsx";
import Loader from "./Loader.jsx";
import PageHeader from "./PageHeader.jsx";

const formatTimestamp = (value) => new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
const pretty = (value) => value == null ? "No recorded values" : JSON.stringify(value, null, 2);

export default function AuditLogList({ endpoint, token, platform = false, title = "Audit logs", description = "Review important actions recorded for your restaurant." }) {
  const emptyFilters = { view: "restaurant", restaurant: "", actor_type: "", actor_role: "", actor: "", action: "", resource_type: "", from: "", to: "" };
  const [filters, setFilters] = useState(emptyFilters);
  const [appliedFilters, setAppliedFilters] = useState(filters);
  const [restaurantOptions, setRestaurantOptions] = useState([]);
  const [items, setItems] = useState([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    const query = new URLSearchParams({ page: String(page), page_size: "30" });
    if (platform) for (const [key, value] of Object.entries(appliedFilters)) if (value) query.set(key, value);
    try { const response = await apiClient(`${endpoint}?${query.toString()}`, { token }); setItems(response.data?.items || []); setTotal(response.data?.total || 0); setError(""); }
    catch (exception) { setError(exception.message || "Audit logs could not be loaded"); }
    finally { setLoading(false); }
  }, [endpoint, page, token, platform, appliedFilters]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (!platform) return undefined;
    let active = true;
    const timer = window.setTimeout(async () => {
      try {
        const query = new URLSearchParams();
        if (filters.restaurant) query.set("search", filters.restaurant);
        const response = await apiClient(`/platform-admin/audit-logs/restaurants${query.size ? `?${query}` : ""}`, { token });
        if (active) setRestaurantOptions(response.data || []);
      } catch { if (active) setRestaurantOptions([]); }
    }, 200);
    return () => { active = false; window.clearTimeout(timer); };
  }, [platform, token, filters.restaurant]);
  const setFilter = (field, value) => { setFilters((current) => ({ ...current, [field]: value })); setPage(1); };
  const pageCount = Math.max(1, Math.ceil(total / 30));
  const activeFilters = Object.entries(appliedFilters).filter(([key, value]) => value && !(key === "view" && value === "all"));

  return <div className="space-y-6">
    <PageHeader title={title} description={description} />
    {platform ? <Card title="Filter audit logs" description="Filter by activity scope, restaurant, actor, action, resource and date range.">
      <form className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" onSubmit={(event) => { event.preventDefault(); setPage(1); setAppliedFilters(filters); }}>
        <label className="space-y-1 text-sm font-medium text-text-primary">Activity view<select value={filters.view} onChange={(event) => setFilter("view", event.target.value)} className="min-h-11 w-full rounded-control border border-border bg-surface px-3 font-normal"><option value="all">All Activity</option><option value="restaurant">Restaurant Activity</option><option value="platform">Platform Activity</option></select></label>
        <label className="space-y-1 text-sm font-medium text-text-primary">Restaurant name or slug<input list="audit-restaurant-options" placeholder="All Restaurants" value={filters.restaurant} onChange={(event) => setFilter("restaurant", event.target.value)} className="min-h-11 w-full rounded-control border border-border bg-surface px-3 font-normal" /><datalist id="audit-restaurant-options">{restaurantOptions.map((restaurant) => <option key={restaurant.slug} value={restaurant.slug} label={restaurant.name} />)}</datalist></label>
        <label className="space-y-1 text-sm font-medium text-text-primary">Actor type<select value={filters.actor_type} onChange={(event) => setFilter("actor_type", event.target.value)} className="min-h-11 w-full rounded-control border border-border bg-surface px-3 font-normal"><option value="">All actor types</option><option value="platform_admin">Platform Admin</option><option value="restaurant_user">Restaurant User (Owner/Staff)</option><option value="system">System / Service</option><option value="customer">Customer</option></select></label>
        <label className="space-y-1 text-sm font-medium text-text-primary">Restaurant user role<select value={filters.actor_role} onChange={(event) => setFilter("actor_role", event.target.value)} className="min-h-11 w-full rounded-control border border-border bg-surface px-3 font-normal"><option value="">All roles</option><option value="owner">Restaurant Owner</option><option value="staff">Restaurant Staff</option><option value="manager">Restaurant Manager</option></select></label>
        <label className="space-y-1 text-sm font-medium text-text-primary">Actor name or email<input value={filters.actor} onChange={(event) => setFilter("actor", event.target.value)} className="min-h-11 w-full rounded-control border border-border bg-surface px-3 font-normal focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus" /></label>
        <label className="space-y-1 text-sm font-medium text-text-primary">Exact action<input placeholder="reservation.updated" value={filters.action} onChange={(event) => setFilter("action", event.target.value)} className="min-h-11 w-full rounded-control border border-border bg-surface px-3 font-normal focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus" /></label>
        <label className="space-y-1 text-sm font-medium text-text-primary">Exact resource type<input placeholder="reservation" value={filters.resource_type} onChange={(event) => setFilter("resource_type", event.target.value)} className="min-h-11 w-full rounded-control border border-border bg-surface px-3 font-normal focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus" /></label>
        <label className="space-y-1 text-sm font-medium text-text-primary">From date<input type="date" value={filters.from} onChange={(event) => setFilter("from", event.target.value)} className="min-h-11 w-full rounded-control border border-border bg-surface px-3 font-normal" /></label>
        <label className="space-y-1 text-sm font-medium text-text-primary">To date<input type="date" value={filters.to} onChange={(event) => setFilter("to", event.target.value)} className="min-h-11 w-full rounded-control border border-border bg-surface px-3 font-normal" /></label>
        <div className="flex items-end gap-2"><Button type="submit">Apply filters</Button><Button type="button" variant="secondary" onClick={() => { const cleared = { ...emptyFilters, view: "all" }; setFilters(cleared); setAppliedFilters(cleared); setPage(1); }}>Clear filters</Button></div>
      </form>
    </Card> : null}
    {platform && activeFilters.length ? <p className="text-sm text-text-secondary">Active filters: {activeFilters.map(([key, value]) => `${key.replaceAll("_", " ")}: ${key === "restaurant" ? restaurantOptions.find((item) => item.slug === value)?.name || value : value}`).join(" · ")}</p> : null}
    {error ? <ErrorState title="Audit logs could not be loaded" description={error} onRetry={load} /> : loading ? <Loader variant="section" label="Loading audit logs…" /> : items.length === 0 ? <EmptyState title="No audit activity yet" description="Important actions will appear here after they occur." /> : <>
      <Card title={`${total} recorded ${total === 1 ? "event" : "events"}`} description="Audit records are read only.">
        <ol className="divide-y divide-border">{items.map((item) => <li key={item.id} className="py-4 first:pt-0 last:pb-0">
          <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-sm font-semibold text-text-primary">{String(item.action || "Activity").replace(/[._-]+/g, " ")}</h2><p className="mt-1 text-sm text-text-secondary">{item.resource_type || "Resource"}{item.restaurant_name ? ` · ${item.restaurant_name}` : ""}{item.actor_name ? ` · ${item.actor_name}` : item.actor_type ? ` · ${item.actor_type.replaceAll("_", " ")}` : ""}</p></div><time className="text-xs text-text-secondary" dateTime={item.timestamp}>{formatTimestamp(item.timestamp)}</time></div>
          {(item.before != null || item.after != null || Object.keys(item.details || {}).length > 0) ? <details className="mt-3 rounded-control border border-border bg-surface-muted/50 p-3"><summary className="cursor-pointer text-sm font-medium text-brand-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus">View recorded changes</summary><div className="mt-3 grid gap-3 lg:grid-cols-2">{item.before != null ? <div><h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-text-secondary">Before</h3><pre className="max-h-64 overflow-auto rounded-control bg-surface p-3 text-xs text-text-primary">{pretty(item.before)}</pre></div> : null}{item.after != null ? <div><h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-text-secondary">After</h3><pre className="max-h-64 overflow-auto rounded-control bg-surface p-3 text-xs text-text-primary">{pretty(item.after)}</pre></div> : null}{Object.keys(item.details || {}).length ? <div className="lg:col-span-2"><h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-text-secondary">Details</h3><pre className="max-h-64 overflow-auto rounded-control bg-surface p-3 text-xs text-text-primary">{pretty(item.details)}</pre></div> : null}</div></details> : null}
        </li>)}</ol>
      </Card>
      {pageCount > 1 ? <div className="flex items-center justify-between"><p className="text-sm text-text-secondary">Page {page} of {pageCount}</p><div className="flex gap-2"><Button variant="secondary" disabled={page <= 1} onClick={() => setPage((current) => current - 1)}>Previous</Button><Button variant="secondary" disabled={page >= pageCount} onClick={() => setPage((current) => current + 1)}>Next</Button></div></div> : null}
    </>}
  </div>;
}
