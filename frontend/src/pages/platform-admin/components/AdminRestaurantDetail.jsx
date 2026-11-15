import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import Button from "../../../components/Button.jsx";
import Card from "../../../components/Card.jsx";
import PageHeader from "../../../components/PageHeader.jsx";
import Loader from "../../../components/Loader.jsx";
import ErrorState from "../../../components/ErrorState.jsx";
import EmptyState from "../../../components/EmptyState.jsx";
import StatusBadge from "../../../components/StatusBadge.jsx";
import Alert from "../../../components/Alert.jsx";
import { ResponsiveTable, Table, TableHeader, TableBody, TableRow, TableHead, TableCell, TableCaption } from "../../../components/Table.jsx";
import { platformAdminRequest } from "../../../services/platformAdminService.js";
import { ROLE_LABELS } from "../../../constants/roles.js";
import RestaurantStatusControl from "./RestaurantStatusControl.jsx";
import AdminActivityFeed from "./AdminActivityFeed.jsx";
import { isRestaurantActive } from "./adminUtils.js";

const formatDate = (value) => {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
};
const formatTime = (value) => value ? String(value).slice(0, 5) : "—";
const roleLabel = (role) => ROLE_LABELS[String(role || "").toUpperCase()] || ({ owner: "Restaurant admin", manager: "Manager", staff: "Staff" })[String(role || "").toLowerCase()] || role || "—";

const AdminRestaurantDetail = ({ token }) => {
  const { slug } = useParams();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const load = useCallback(async ({ showLoading = true } = {}) => {
    if (showLoading) setLoading(true);
    setError("");
    try { setData((await platformAdminRequest(`/restaurants/${encodeURIComponent(slug)}`, token)).data); }
    catch (exception) { setError(exception.message || "Unable to load restaurant details"); }
    finally { if (showLoading) setLoading(false); }
  }, [slug, token]);
  useEffect(() => { load(); }, [load]);

  if (loading) return <><PageHeader title="Restaurant details" description="Review restaurant information, team, reservation summary and platform activity." /><Loader variant="section" label="Loading restaurant details…" /></>;
  if (error && !data) return <><PageHeader title="Restaurant details" description="Review restaurant information and activity." /><ErrorState className="mt-6" title="Restaurant details could not be loaded" description={error} onRetry={() => load()} /></>;
  const restaurant = data?.restaurant || {};
  const users = data?.users || [];
  const reservationStats = data?.reservation_stats || {};
  const statuses = Object.entries(reservationStats.by_status || {});
  return <div className="space-y-5">
    <PageHeader title={restaurant.name || "Restaurant details"} description="Restaurant account, team and reservation overview." action={<Link to="/platform-admin/restaurants" className="inline-flex min-h-10 items-center justify-center rounded-control border border-border bg-surface px-4 py-2 text-sm font-medium text-text-primary hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus">All restaurants</Link>} />
    {error ? <Alert variant="error" title="Restaurant information could not be refreshed">{error}</Alert> : null}
    <Card title="Restaurant summary" description="Account and public-facing information.">
      <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2 xl:grid-cols-3">
        <SummaryItem label="Email" value={restaurant.email} />
        <SummaryItem label="Phone" value={restaurant.phone} />
        <SummaryItem label="Address" value={restaurant.address} />
        <SummaryItem label="Booking slug" value={restaurant.slug} />
        <SummaryItem label="Operating hours" value={restaurant.opening_time && restaurant.closing_time ? `${formatTime(restaurant.opening_time)} – ${formatTime(restaurant.closing_time)}` : "—"} />
        <SummaryItem label="Timezone" value={restaurant.timezone} />
        <SummaryItem label="Registered" value={formatDate(restaurant.created_at)} />
      </dl>
      <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-border pt-4"><StatusBadge status={isRestaurantActive(restaurant.is_active) ? "active" : "inactive"} /><RestaurantStatusControl restaurant={restaurant} token={token} onChanged={() => load({ showLoading: false })} /></div>
    </Card>

    <Card title="Users and staff" description={`${users.length.toLocaleString()} account${users.length === 1 ? "" : "s"} associated with this restaurant.`} contentClassName="p-0">
      {users.length === 0 ? <div className="p-4 sm:p-6"><EmptyState title="No users found" description="There are no user accounts associated with this restaurant." /></div> : <>
        <div className="hidden md:block"><ResponsiveTable className="rounded-none border-0"><Table><TableCaption className="sr-only">Restaurant users and staff</TableCaption><TableHeader><TableRow><TableHead>Name</TableHead><TableHead>Email</TableHead><TableHead>Phone</TableHead><TableHead>Role</TableHead><TableHead>Status</TableHead><TableHead>Joined</TableHead></TableRow></TableHeader><TableBody>
          {users.map((user) => <TableRow key={user.email}><TableCell className="font-medium">{user.name || "—"}</TableCell><TableCell>{user.email || "—"}</TableCell><TableCell>{user.phone || "—"}</TableCell><TableCell>{roleLabel(user.role)}</TableCell><TableCell><StatusBadge status={isRestaurantActive(user.is_active) ? "active" : "inactive"} /></TableCell><TableCell>{formatDate(user.created_at)}</TableCell></TableRow>)}
        </TableBody></Table></ResponsiveTable></div>
        <ul className="divide-y divide-border md:hidden" aria-label="Restaurant users and staff">{users.map((user) => <li key={user.email} className="p-4"><div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="truncate font-medium text-text-primary">{user.name || "—"}</p><p className="mt-1 break-all text-sm text-text-secondary">{user.email || "—"}</p>{user.phone ? <p className="mt-1 text-sm text-text-secondary">{user.phone}</p> : null}</div><StatusBadge status={isRestaurantActive(user.is_active) ? "active" : "inactive"} /></div><p className="mt-2 text-xs text-text-secondary">{roleLabel(user.role)} · Joined {formatDate(user.created_at)}</p></li>)}</ul>
      </>}
    </Card>

    <Card title="Reservation summary" description="Reservation totals and statuses provided by the platform overview service.">
      <p className="mb-4 text-3xl font-semibold tabular-nums text-text-primary">{Number(reservationStats.total || 0).toLocaleString()} <span className="text-sm font-normal text-text-secondary">total reservations</span></p>
      {statuses.length ? <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">{statuses.map(([status, count]) => <div key={status} className="flex min-w-0 flex-col gap-2 rounded-control bg-surface-muted p-3"><StatusBadge status={status} /><p className="text-xl font-semibold tabular-nums text-text-primary">{Number(count || 0).toLocaleString()}</p></div>)}</div> : <p className="text-sm text-text-secondary">No reservation statuses to show.</p>}
    </Card>

    <Card title="Recent activity" description="Platform events associated with this restaurant."><AdminActivityFeed items={data?.recent_activity || []} emptyTitle="No restaurant activity yet" emptyDescription="Recorded events for this restaurant will appear here." /></Card>
  </div>;
};
function SummaryItem({ label, value }) { return <div className="min-w-0"><dt className="text-xs font-medium text-text-secondary">{label}</dt><dd className="mt-1 break-words text-sm font-medium text-text-primary">{value || "—"}</dd></div>; }
export default AdminRestaurantDetail;
