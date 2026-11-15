import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import Button from "../../../components/Button.jsx";
import Card from "../../../components/Card.jsx";
import MetricCard from "../../../components/MetricCard.jsx";
import PageHeader from "../../../components/PageHeader.jsx";
import Loader from "../../../components/Loader.jsx";
import ErrorState from "../../../components/ErrorState.jsx";
import StatusBadge from "../../../components/StatusBadge.jsx";
import { platformAdminRequest } from "../../../services/platformAdminService.js";
import { isRestaurantActive } from "./adminUtils.js";
import AdminActivityFeed from "./AdminActivityFeed.jsx";

const number = (value) => Number(value || 0).toLocaleString();
const formatDate = (value) => {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
};
const AdminOverview = ({ token }) => {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    setLoading(true); setError("");
    try { setData((await platformAdminRequest("/overview", token)).data); }
    catch (exception) { setError(exception.message || "Unable to load platform overview"); }
    finally { setLoading(false); }
  }, [token]);
  useEffect(() => { load(); }, [load]);

  if (loading) return <><PageHeader title="Overview" description="A snapshot of restaurants, users and booking activity across Bookdine." /><Loader variant="section" label="Loading platform overview…" /></>;
  if (error && !data) return <><PageHeader title="Overview" description="A snapshot of platform activity." /><ErrorState className="mt-6" title="Overview could not be loaded" description={error} onRetry={load} /></>;

  const totals = data?.totals || {};
  return <div className="space-y-6">
    <PageHeader title="Overview" description="A snapshot of restaurants, users and booking activity across Bookdine." action={<Button variant="secondary" onClick={load}>Refresh</Button>} />
    {error ? <ErrorState title="Overview refresh failed" description={error} onRetry={load} /> : null}
    <section aria-label="Platform metrics" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <MetricCard label="Restaurants" value={number(totals.restaurants)} trend={`${number(totals.active_restaurants)} active`} />
      <MetricCard label="Active restaurants" value={number(totals.active_restaurants)} trend={`${number(totals.inactive_restaurants)} inactive`} />
      <MetricCard label="Users" value={number(totals.users)} trend={`${number(totals.staff)} staff and managers`} />
      <MetricCard label="Reservations today" value={number(totals.reservations_today)} trend={`${number(totals.reservations)} all-time reservations`} />
    </section>
    <section className="grid min-w-0 gap-5 xl:grid-cols-[minmax(0,1.1fr)_minmax(20rem,0.9fr)]">
      <Card title="Recent restaurants" description="Latest restaurants registered on Bookdine." actions={<Link to="/platform-admin/restaurants" className="inline-flex min-h-9 items-center rounded-control px-3 text-sm font-medium text-brand-800 hover:bg-brand-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus">View all</Link>}>
        {data?.recent_restaurants?.length ? <ul className="divide-y divide-border">{data.recent_restaurants.map((restaurant, index) => <li key={`${restaurant.slug || restaurant.email || restaurant.name}-${index}`} className="flex min-w-0 items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
          <div className="min-w-0"><p className="truncate text-sm font-medium text-text-primary">{restaurant.name || "Unnamed restaurant"}</p><p className="truncate text-xs text-text-secondary">{restaurant.email || "No email"} · Joined {formatDate(restaurant.created_at)}</p></div>
          <StatusBadge status={isRestaurantActive(restaurant.is_active) ? "active" : "inactive"} />
        </li>)}</ul> : <p className="text-sm text-text-secondary">No restaurants to show yet.</p>}
      </Card>
      <Card title="Recent platform activity" description="Latest recorded platform events." actions={<Link to="/platform-admin/activity" className="text-sm font-medium text-brand-800 hover:underline">View activity</Link>}>
        <AdminActivityFeed items={data?.recent_activity || []} />
      </Card>
    </section>
  </div>;
};
export default AdminOverview;
