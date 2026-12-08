import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ROUTES } from "../../constants/routes.js";
import { useAuth } from "../../hooks/useAuth.js";
import { getDashboardOverview } from "../../services/dashboardService.js";
import { updateReservationStatus, cancelReservation } from "../../services/reservationService.js";
import Button from "../../components/Button.jsx";
import PageContainer from "../../components/PageContainer.jsx";
import PageHeader from "../../components/PageHeader.jsx";
import MetricCard from "../../components/MetricCard.jsx";
import Card from "../../components/Card.jsx";
import Loader from "../../components/Loader.jsx";
import ErrorState from "../../components/ErrorState.jsx";
import Alert from "../../components/Alert.jsx";
import EmptyState from "../../components/EmptyState.jsx";
import StatusBadge from "../../components/StatusBadge.jsx";
import ReservationActions from "../../components/ReservationActions.jsx";
import { ResponsiveTable, Table, TableHeader, TableBody, TableRow, TableHead, TableCell, TableCaption } from "../../components/Table.jsx";

const STATUSES = ["pending", "confirmed", "seated", "completed", "cancelled", "no_show"];
const formatTime = (time) => {
  const [hour, minute] = String(time || "").slice(0, 5).split(":").map(Number);
  if (!Number.isFinite(hour) || !Number.isFinite(minute)) return "—";
  return `${hour % 12 || 12}:${String(minute).padStart(2, "0")} ${hour >= 12 ? "PM" : "AM"}`;
};
const formatDate = (value) => {
  if (!value) return "Today";
  const date = new Date(`${String(value).slice(0, 10)}T12:00:00`);
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
};

const Dashboard = () => {
  const { accessToken, user } = useAuth();
  const [overview, setOverview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [mutationError, setMutationError] = useState("");

  const loadOverview = useCallback(async ({ showLoading = true } = {}) => {
    if (showLoading) setLoading(true);
    setError("");
    try { setOverview(await getDashboardOverview(accessToken)); }
    catch (err) { setError(err.message || "Unable to load dashboard data"); }
    finally { if (showLoading) setLoading(false); }
  }, [accessToken]);
  useEffect(() => { loadOverview(); }, [loadOverview]);

  const changeStatus = async (id, status) => {
    setMutationError("");
    try { await updateReservationStatus(accessToken, id, status); await loadOverview({ showLoading: false }); }
    catch (err) { setMutationError(err.message || "Unable to update reservation"); }
  };
  const cancel = async (id) => {
    setMutationError("");
    try { await cancelReservation(accessToken, id); await loadOverview({ showLoading: false }); }
    catch (err) { setMutationError(err.message || "Unable to cancel reservation"); }
  };

  const actionLinks = <><Link className="inline-flex min-h-10 items-center justify-center rounded-control bg-brand-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-brand-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2" to={ROUTES.reservations}>View reservations</Link><Link className="inline-flex min-h-10 items-center justify-center rounded-control border border-border bg-surface px-4 py-2 text-sm font-medium text-text-primary transition-colors hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2" to={ROUTES.tables}>Manage tables</Link>{user?.role === "RESTAURANT_ADMIN" ? <Link className="hidden min-h-10 items-center justify-center rounded-control px-4 py-2 text-sm font-medium text-text-secondary hover:bg-surface-muted hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus sm:inline-flex" to={ROUTES.settings}>Settings</Link> : null}</>;
  if (loading) return <PageContainer flush><Loader label="Loading dashboard…" variant="page" /></PageContainer>;
  if (error && !overview) return <PageContainer flush><PageHeader title="Dashboard" description="Overview of today's restaurant activity." /> <ErrorState className="mt-6" description={error} onRetry={() => loadOverview()} /></PageContainer>;

  const counts = overview?.status_counts || {};
  const resources = overview?.restaurant_resources;
  return <PageContainer flush className="max-w-none">
    <div className="mx-auto max-w-7xl space-y-6">
      <PageHeader title="Dashboard" description={`Overview of today's activity${overview?.restaurant_name ? ` at ${overview.restaurant_name}` : ""}.`} action={actionLinks} />
      {error ? <Alert variant="error" title="Dashboard refresh failed" className="mt-5">{error}</Alert> : null}
      {mutationError ? <Alert variant="error" title="Reservation update failed" className="mt-5">{mutationError}</Alert> : null}

      <section className="grid gap-4 sm:grid-cols-2">
        <MetricCard label="Today's reservations" value={overview?.today_total ?? 0} trend="Bookings scheduled for today" />
        <MetricCard label="Upcoming reservations" value={overview?.upcoming_total ?? 0} trend="After today, through the next 30 days" />
      </section>

      {resources ? <Card title="Restaurant setup" description="Current resources and subscription capacity."><div className="grid gap-3 sm:grid-cols-3"><div className="rounded-control bg-surface-muted p-3 text-sm"><p className="text-text-secondary">Tables</p><p className="mt-1 font-semibold">{resources.tables} / {resources.entitlements?.max_tables?.value ?? "—"}</p></div><div className="rounded-control bg-surface-muted p-3 text-sm"><p className="text-text-secondary">Additional staff</p><p className="mt-1 font-semibold">{resources.additional_staff} / {resources.entitlements?.max_staff?.value ?? "—"}</p></div><div className="rounded-control bg-surface-muted p-3 text-sm"><p className="text-text-secondary">Subscription</p><p className="mt-1 font-semibold capitalize">{resources.subscription?.plan?.name || "Plan"} · {resources.subscription?.status || "Unknown"}</p></div></div></Card> : null}
      {user?.role === "RESTAURANT_ADMIN" && resources?.tables === 0 && overview?.upcoming_total === 0 ? <Card title="Start receiving reservations" description="Add your first table and check your restaurant settings. Your reservation totals will update as real bookings arrive."><div className="flex flex-wrap gap-3"><Link className="inline-flex min-h-10 items-center justify-center rounded-control bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700" to={ROUTES.tables}>Add your first table</Link><Link className="inline-flex min-h-10 items-center justify-center rounded-control border border-border bg-surface px-4 py-2 text-sm font-medium text-text-primary hover:bg-surface-muted" to={ROUTES.settings}>Review restaurant settings</Link></div></Card> : null}

      <Card title="Reservation status" description="Reservations in the upcoming 30-day window." actions={<Button variant="secondary" size="sm" onClick={() => loadOverview({ showLoading: false })}>Refresh</Button>}>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">
          {STATUSES.map((status) => <div key={status} className="flex min-w-0 flex-col gap-2 rounded-control bg-surface-muted p-3">
            <StatusBadge status={status} />
            <p className="text-2xl font-semibold tabular-nums text-text-primary">{counts[status] ?? 0}</p>
          </div>)}
        </div>
      </Card>

      <Card title="Today's reservations" description="Guest, party size, time, table, status and available actions." contentClassName="p-0">
        {!overview?.today_reservations?.length ? <div className="p-4 sm:p-6"><EmptyState title="No reservations scheduled for today" description="New bookings for today will appear here." /></div> : <>
          <div className="hidden overflow-hidden md:block">
            <ResponsiveTable className="rounded-none border-0">
              <Table><TableCaption className="sr-only">Today's restaurant reservations</TableCaption>
                <TableHeader><TableRow><TableHead>Guest</TableHead><TableHead>Party</TableHead><TableHead>Date &amp; time</TableHead><TableHead>Table</TableHead><TableHead>Status</TableHead><TableHead className="min-w-48">Actions</TableHead></TableRow></TableHeader>
                <TableBody>{overview.today_reservations.map((reservation) => <TableRow key={reservation.id}>
                  <TableCell className="font-medium">{reservation.guest_name}</TableCell><TableCell>{reservation.guests} guests</TableCell>
                  <TableCell><span className="block">{formatDate(reservation.date || reservation.reservation_date)}</span><span className="text-xs text-text-secondary">{formatTime(reservation.time || reservation.slot)}</span></TableCell>
                  <TableCell>{reservation.table_number || "Unassigned"}</TableCell><TableCell><StatusBadge status={reservation.status} /></TableCell>
                  <TableCell><ReservationActions reservation={reservation} onStatusChange={changeStatus} onCancel={cancel} compact /></TableCell>
                </TableRow>)}</TableBody>
              </Table>
            </ResponsiveTable>
          </div>
          <ul className="divide-y divide-border md:hidden" aria-label="Today's reservations">
            {overview.today_reservations.map((reservation) => <li key={reservation.id} className="space-y-3 p-4">
              <div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="truncate font-semibold text-text-primary">{reservation.guest_name}</p><p className="mt-1 text-sm text-text-secondary">{reservation.guests} guests · {formatDate(reservation.date || reservation.reservation_date)} at {formatTime(reservation.time || reservation.slot)}</p><p className="mt-1 text-xs text-text-secondary">Table {reservation.table_number || "unassigned"}</p></div><StatusBadge status={reservation.status} /></div>
              <ReservationActions reservation={reservation} onStatusChange={changeStatus} onCancel={cancel} compact />
            </li>)}
          </ul>
        </>}
      </Card>
    </div>
  </PageContainer>;
};

export default Dashboard;
