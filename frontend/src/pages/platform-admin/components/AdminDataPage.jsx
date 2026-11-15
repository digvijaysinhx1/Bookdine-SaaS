import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import Button from "../../../components/Button.jsx";
import Input from "../../../components/Input.jsx";
import Select from "../../../components/Select.jsx";
import Card from "../../../components/Card.jsx";
import PageHeader from "../../../components/PageHeader.jsx";
import Loader from "../../../components/Loader.jsx";
import Alert from "../../../components/Alert.jsx";
import EmptyState from "../../../components/EmptyState.jsx";
import ErrorState from "../../../components/ErrorState.jsx";
import StatusBadge from "../../../components/StatusBadge.jsx";
import { ResponsiveTable, Table, TableHeader, TableBody, TableRow, TableHead, TableCell, TableCaption } from "../../../components/Table.jsx";
import { ROLE_LABELS } from "../../../constants/roles.js";
import { platformAdminRequest } from "../../../services/platformAdminService.js";
import RestaurantStatusControl from "./RestaurantStatusControl.jsx";
import { isRestaurantActive } from "./adminUtils.js";

const RESERVATION_STATUSES = ["PENDING", "CONFIRMED", "SEATED", "COMPLETED", "CANCELLED", "NO_SHOW"];
const pageContent = {
  restaurants: { title: "Restaurants", description: "Review restaurant accounts and manage platform access." },
  users: { title: "Users", description: "Review restaurant owners, staff and their current access status." },
  reservations: { title: "Reservations", description: "Monitor bookings across Bookdine restaurants." },
};
const formatDate = (value) => {
  if (!value) return "—";
  const date = new Date(`${String(value).slice(0, 10)}T12:00:00`);
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
};
const formatTime = (value) => {
  const text = String(value || "").slice(0, 5);
  const [hours, minutes] = text.split(":");
  const hour = Number.parseInt(hours, 10);
  return Number.isFinite(hour) && minutes ? `${hour % 12 || 12}:${minutes} ${hour >= 12 ? "PM" : "AM"}` : "—";
};
const roleLabel = (role) => ROLE_LABELS[String(role || "").toUpperCase()] || ({ owner: "Restaurant admin", manager: "Manager", staff: "Staff" })[String(role || "").toLowerCase()] || role || "—";
const sourceLabel = (source) => ({ online: "Online", walk_in: "Walk in" })[String(source || "").toLowerCase()] || source || "—";

const AdminDataPage = ({ token, kind }) => {
  const { title, description } = pageContent[kind];
  const [data, setData] = useState(null);
  const [restaurants, setRestaurants] = useState([]);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [filters, setFilters] = useState({ search: "", status: "", role: "", date: "", restaurant: "" });

  const load = useCallback(async ({ showLoading = true } = {}) => {
    if (showLoading) setBusy(true);
    setError("");
    try {
      const params = new URLSearchParams(Object.entries(filters).filter(([, value]) => value));
      const query = params.toString();
      setData((await platformAdminRequest(`/${kind}${query ? `?${query}` : ""}`, token)).data);
    } catch (exception) { setError(exception.message || `Unable to load ${title.toLowerCase()}`); }
    finally { if (showLoading) setBusy(false); }
  }, [filters, kind, title, token]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (kind !== "reservations") return;
    platformAdminRequest("/restaurants", token).then((response) => setRestaurants(response.data?.items || [])).catch(() => setRestaurants([]));
  }, [kind, token]);

  const items = data?.items || [];
  const setFilter = (key) => (event) => setFilters((current) => ({ ...current, [key]: event.target.value }));
  const hasFilters = Object.values(filters).some(Boolean);
  const clearFilters = () => setFilters({ search: "", status: "", role: "", date: "", restaurant: "" });
  const onStatusChanged = useCallback(async () => {
    setSuccess("Restaurant status updated successfully.");
    await load({ showLoading: false });
  }, [load]);

  return <div className="space-y-5">
    <PageHeader title={title} description={description} action={<Button variant="secondary" onClick={() => load()} disabled={busy}>Refresh</Button>} />
    {success ? <Alert variant="success">{success}</Alert> : null}
    {error && data ? <Alert variant="error" title={`${title} could not be refreshed`}>{error}</Alert> : null}
    <Card contentClassName="p-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {kind !== "reservations" ? <Input id={`${kind}-search`} label={kind === "users" ? "Search users" : "Search restaurants"} type="search" value={filters.search} onChange={setFilter("search")} placeholder={kind === "users" ? "Name or email" : "Restaurant name or email"} /> : null}
        {kind !== "reservations" ? <Select id={`${kind}-status`} label="Account status" value={filters.status} onChange={setFilter("status")}><option value="">All statuses</option><option value="active">Active</option><option value="inactive">Inactive</option></Select> : null}
        {kind === "users" ? <Select id="users-role" label="Role" value={filters.role} onChange={setFilter("role")}><option value="">All roles</option><option value="RESTAURANT_ADMIN">Restaurant admin</option><option value="MANAGER">Manager</option><option value="STAFF">Staff</option></Select> : null}
        {kind === "reservations" ? <>
          <Input id="reservations-date" label="Reservation date" type="date" value={filters.date} onChange={setFilter("date")} />
          <Select id="reservations-status" label="Reservation status" value={filters.status} onChange={setFilter("status")}><option value="">All statuses</option>{RESERVATION_STATUSES.map((status) => <option key={status} value={status}>{status.replaceAll("_", " ").toLowerCase().replace(/\b\w/g, (letter) => letter.toUpperCase())}</option>)}</Select>
          <Select id="reservations-restaurant" label="Restaurant" value={filters.restaurant} onChange={setFilter("restaurant")}><option value="">All restaurants</option>{restaurants.map((restaurant) => <option key={restaurant.slug} value={restaurant.slug}>{restaurant.name}</option>)}</Select>
        </> : null}
        {hasFilters ? <div className="flex items-end"><Button variant="ghost" onClick={clearFilters}>Clear filters</Button></div> : null}
      </div>
    </Card>

    {busy ? <Loader variant="section" label={`Loading ${title.toLowerCase()}…`} /> : error && !data ? <ErrorState title={`${title} could not be loaded`} description={error} onRetry={() => load()} /> : items.length === 0 ? <EmptyState title={hasFilters ? `No matching ${title.toLowerCase()}` : `No ${title.toLowerCase()} found`} description={hasFilters ? "Try adjusting or clearing the selected filters." : `There are no ${title.toLowerCase()} to display yet.`} action={hasFilters ? <Button variant="secondary" onClick={clearFilters}>Clear filters</Button> : null} /> : <>
      <p className="text-sm text-text-secondary" aria-live="polite">{Number(data?.total || items.length).toLocaleString()} {title.toLowerCase()}</p>
      <DesktopTable kind={kind} items={items} token={token} onStatusChanged={onStatusChanged} />
      <MobileList kind={kind} items={items} token={token} onStatusChanged={onStatusChanged} />
    </>}
  </div>;
};

function DesktopTable({ kind, items, token, onStatusChanged }) {
  const columns = kind === "restaurants" ? ["Restaurant", "Contact", "Joined", "Users", "Reservations", "Status", "Actions"] : kind === "users" ? ["User", "Restaurant", "Role", "Status", "Joined"] : ["Restaurant", "Customer", "Date & time", "Guests", "Status", "Source"];
  return <div className="hidden md:block">
    <ResponsiveTable><Table><TableCaption className="sr-only">Platform {kind}</TableCaption><TableHeader><TableRow>{columns.map((column) => <TableHead key={column}>{column}</TableHead>)}</TableRow></TableHeader>
      <TableBody>{items.map((item, index) => {
        const key = item.slug || item.email || item.reference || index;
        if (kind === "restaurants") return <TableRow key={key}>
          <TableCell><RestaurantName item={item} /></TableCell><TableCell><ContactCell email={item.email} phone={item.phone} /></TableCell><TableCell>{formatDate(item.created_at)}</TableCell><TableCell>{Number(item.total_users || 0).toLocaleString()}</TableCell><TableCell>{Number(item.total_reservations || 0).toLocaleString()}</TableCell><TableCell><StatusBadge status={isRestaurantActive(item.is_active) ? "active" : "inactive"} /></TableCell><TableCell><div className="flex min-w-36 flex-col items-start gap-2"><Link className="text-sm font-medium text-brand-800 hover:underline" to={`/platform-admin/restaurants/${encodeURIComponent(item.slug)}`}>View details</Link><RestaurantStatusControl restaurant={item} token={token} onChanged={onStatusChanged} /></div></TableCell>
        </TableRow>;
        if (kind === "users") return <TableRow key={key}><TableCell><p className="font-medium">{item.name || "—"}</p><p className="text-xs text-text-secondary">{item.email || "—"}</p></TableCell><TableCell>{item.restaurant_name || "—"}</TableCell><TableCell>{roleLabel(item.role)}</TableCell><TableCell><StatusBadge status={isRestaurantActive(item.is_active) ? "active" : "inactive"} /></TableCell><TableCell>{formatDate(item.created_at)}</TableCell></TableRow>;
        return <TableRow key={key}><TableCell>{item.restaurant_name || "—"}</TableCell><TableCell className="font-medium">{item.customer_name || "—"}</TableCell><TableCell><span className="block whitespace-nowrap">{formatDate(item.date)}</span><span className="text-xs text-text-secondary">{formatTime(item.time)}</span></TableCell><TableCell>{item.guests ?? "—"}</TableCell><TableCell><StatusBadge status={item.status} /></TableCell><TableCell>{sourceLabel(item.source)}</TableCell></TableRow>;
      })}</TableBody>
    </Table></ResponsiveTable>
  </div>;
}

function MobileList({ kind, items, token, onStatusChanged }) {
  return <ul className="space-y-3 md:hidden" aria-label={`Platform ${kind}`}>
    {items.map((item, index) => {
      const key = item.slug || item.email || item.reference || index;
      if (kind === "restaurants") return <li key={key}><Card contentClassName="p-4"><div className="flex items-start justify-between gap-3"><RestaurantName item={item} /><StatusBadge status={isRestaurantActive(item.is_active) ? "active" : "inactive"} /></div><div className="mt-3"><ContactCell email={item.email} phone={item.phone} /></div><p className="mt-3 text-xs text-text-secondary">Joined {formatDate(item.created_at)} · {Number(item.total_users || 0)} users · {Number(item.total_reservations || 0)} reservations</p><div className="mt-3 flex items-center justify-between gap-3"><Link className="text-sm font-medium text-brand-800 hover:underline" to={`/platform-admin/restaurants/${encodeURIComponent(item.slug)}`}>View details</Link><RestaurantStatusControl restaurant={item} token={token} onChanged={onStatusChanged} /></div></Card></li>;
      if (kind === "users") return <li key={key}><Card contentClassName="p-4"><div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="truncate font-medium text-text-primary">{item.name || "—"}</p><p className="mt-1 break-all text-sm text-text-secondary">{item.email || "—"}</p></div><StatusBadge status={isRestaurantActive(item.is_active) ? "active" : "inactive"} /></div><dl className="mt-3 grid grid-cols-2 gap-3 text-sm"><div><dt className="text-xs text-text-secondary">Role</dt><dd className="mt-1 font-medium">{roleLabel(item.role)}</dd></div><div><dt className="text-xs text-text-secondary">Restaurant</dt><dd className="mt-1 truncate font-medium">{item.restaurant_name || "—"}</dd></div></dl><p className="mt-3 text-xs text-text-secondary">Joined {formatDate(item.created_at)}</p></Card></li>;
      return <li key={key}><Card contentClassName="p-4"><div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="truncate font-medium text-text-primary">{item.customer_name || "—"}</p><p className="mt-1 truncate text-sm text-text-secondary">{item.restaurant_name || "—"}</p></div><StatusBadge status={item.status} /></div><dl className="mt-3 grid grid-cols-2 gap-3 text-sm"><div><dt className="text-xs text-text-secondary">Date &amp; time</dt><dd className="mt-1 font-medium">{formatDate(item.date)} · {formatTime(item.time)}</dd></div><div><dt className="text-xs text-text-secondary">Guests</dt><dd className="mt-1 font-medium">{item.guests ?? "—"}</dd></div><div><dt className="text-xs text-text-secondary">Source</dt><dd className="mt-1 font-medium">{sourceLabel(item.source)}</dd></div></dl></Card></li>;
    })}
  </ul>;
}

function RestaurantName({ item }) {
  return <div className="min-w-0"><Link className="block max-w-64 truncate font-semibold text-text-primary hover:text-brand-800 hover:underline" to={`/platform-admin/restaurants/${encodeURIComponent(item.slug)}`}>{item.name || "Unnamed restaurant"}</Link><p className="mt-0.5 truncate text-xs text-text-secondary">{item.slug || "Public slug unavailable"}</p></div>;
}
function ContactCell({ email, phone }) { return <div className="min-w-40"><p className="break-all text-sm text-text-primary">{email || "—"}</p><p className="mt-0.5 text-xs text-text-secondary">{phone || "No phone"}</p></div>; }

export default AdminDataPage;
