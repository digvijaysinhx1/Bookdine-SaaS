import { useState, useEffect, useCallback } from "react";
import { useAuth } from "../../hooks/useAuth.js";
import { getReservations, createReservation, updateReservationStatus, cancelReservation, editReservation } from "../../services/reservationService.js";
import { getTables } from "../../services/tableService.js";
import Button from "../../components/Button.jsx";
import Alert from "../../components/Alert.jsx";
import Loader from "../../components/Loader.jsx";
import ErrorState from "../../components/ErrorState.jsx";
import EmptyState from "../../components/EmptyState.jsx";
import PageContainer from "../../components/PageContainer.jsx";
import PageHeader from "../../components/PageHeader.jsx";
import Dialog from "../../components/Dialog.jsx";
import ReservationCard from "../../components/ReservationCard.jsx";
import ReservationActions from "../../components/ReservationActions.jsx";
import StatusBadge from "../../components/StatusBadge.jsx";
import ReservationFilters from "../../components/ReservationFilters.jsx";
import ReservationForm from "../../components/ReservationForm.jsx";
import { ResponsiveTable, Table, TableHeader, TableBody, TableRow, TableHead, TableCell, TableCaption } from "../../components/Table.jsx";

const formatTime = (timeString) => {
  const time = String(timeString || "").includes("T") ? String(timeString).slice(11, 16) : String(timeString || "").slice(0, 5);
  const [hours, minutes] = time.split(":");
  const hour = Number.parseInt(hours, 10);
  return Number.isFinite(hour) && minutes ? `${hour % 12 || 12}:${minutes} ${hour >= 12 ? "PM" : "AM"}` : timeString || "—";
};
const formatDate = (value) => {
  if (!value) return "—";
  const date = new Date(`${String(value).slice(0, 10)}T12:00:00`);
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", year: "numeric" });
};

const Reservations = () => {
  const { accessToken } = useAuth();
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [reservations, setReservations] = useState([]);
  const [filters, setFilters] = useState({ status: "", date: "", source: "", search: "", guests: "", table: "", sort: "earliest" });
  const [searchInput, setSearchInput] = useState("");
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editing, setEditing] = useState(null);
  const [tables, setTables] = useState([]);
  const notifySuccess = (message) => {
    setSuccessMessage(message);
    window.setTimeout(() => setSuccessMessage(""), 3000);
  };

  const fetchReservations = useCallback(async ({ showLoading = true } = {}) => {
    if (showLoading) setIsLoading(true);
    setError("");
    try {
      const data = await getReservations(accessToken, { ...filters, page, page_size: 50 });
      setReservations(Array.isArray(data) ? data : []);
      setHasMore(Array.isArray(data) && data.length === 50);
    } catch (err) { setError(err.message || "Failed to load reservations"); }
    finally { if (showLoading) setIsLoading(false); }
  }, [accessToken, filters, page]);
  useEffect(() => { fetchReservations(); }, [fetchReservations]);
  useEffect(() => {
    const timeout = setTimeout(() => {
      setPage(1);
      setFilters((current) => current.search === searchInput ? current : { ...current, search: searchInput });
    }, 300);
    return () => clearTimeout(timeout);
  }, [searchInput]);

  const updateFilter = (key, value) => {
    setPage(1);
    if (key === "search") { setSearchInput(value); return; }
    setFilters((current) => ({ ...current, [key]: value, ...(key === "status" && ["COMPLETED", "CANCELLED", "NO_SHOW"].includes(value) && current.sort === "earliest" ? { sort: "recently_created" } : {}) }));
  };
  const clearFilters = () => { setSearchInput(""); setFilters({ status: "", date: "", source: "", search: "", guests: "", table: "", sort: "earliest" }); setPage(1); };
  const openEdit = async (reservation) => {
    setError("");
    try {
      const rows = await getTables(accessToken);
      setTables(rows);
      const matched = rows.find((table) => String(table.table_number) === String(reservation.table_number));
      setEditing({ ...reservation, table_id: matched?.id || "", slot: reservation.slot, source: reservation.source === "online" ? "Widget" : "Walk In" });
    } catch (err) { setError(err.message || "Could not load restaurant tables"); }
  };
  const saveEdit = async (payload) => {
    setIsSubmitting(true); setError("");
    try { await editReservation(accessToken, editing.id, payload); notifySuccess("Reservation updated successfully."); setEditing(null); await fetchReservations({ showLoading: false }); }
    catch (err) { setError(err.message || "Failed to update reservation"); }
    finally { setIsSubmitting(false); }
  };
  const create = async (reservationData) => {
    setIsSubmitting(true); setError("");
    try {
      await createReservation(accessToken, reservationData);
      notifySuccess("Reservation created successfully.");
      setShowCreateModal(false);
      await fetchReservations({ showLoading: false });
    } catch (err) { setError(err.message || "Failed to create reservation"); }
    finally { setIsSubmitting(false); }
  };
  const changeStatus = async (id, status) => {
    setError("");
    try { await updateReservationStatus(accessToken, id, status); notifySuccess(`Reservation marked as ${status.replaceAll("_", " ")}.`); await fetchReservations({ showLoading: false }); }
    catch (err) { setError(err.message || "Failed to update reservation status"); }
  };
  const cancel = async (id) => {
    setError("");
    try { await cancelReservation(accessToken, id); notifySuccess("Reservation cancelled successfully."); await fetchReservations({ showLoading: false }); }
    catch (err) { setError(err.message || "Failed to cancel reservation"); }
  };

  const hasFilters = Boolean(filters.status || filters.date || filters.source || filters.guests || filters.table || searchInput || filters.sort !== "earliest");
  return <PageContainer flush className="max-w-none">
    <div className="mx-auto max-w-7xl space-y-6">
      <PageHeader title="Reservations" description="Manage upcoming and past reservations." action={<Button onClick={() => { setError(""); setShowCreateModal(true); }}>Create reservation</Button>} />
      {error && reservations.length > 0 && !showCreateModal ? <Alert variant="error" title="Reservation update failed" className="mt-5">{error}</Alert> : null}
      {successMessage ? <Alert variant="success" className="mt-5">{successMessage}</Alert> : null}
      <ReservationFilters filters={{ ...filters, search: searchInput }} onFilterChange={updateFilter} />

      {isLoading ? <Loader variant="section" label="Loading reservations…" /> : error && reservations.length === 0 ? <ErrorState title="Reservations could not be loaded" description={error} onRetry={() => fetchReservations()} /> : reservations.length === 0 ?
        <EmptyState title={hasFilters ? "No matching reservations" : "No reservations yet"} description={hasFilters ? "Try changing or clearing your filters." : "Reservations will appear here when they are created."} action={hasFilters ? <Button variant="secondary" onClick={clearFilters}>Clear filters</Button> : <Button onClick={() => { setError(""); setShowCreateModal(true); }}>Create reservation</Button>} /> : <>
          <p className="text-sm text-text-secondary" aria-live="polite">Showing {reservations.length} reservation{reservations.length === 1 ? "" : "s"}{hasFilters ? " matching your filters" : ""}</p>
          <div className="hidden md:block">
            <ResponsiveTable>
              <Table><TableCaption className="sr-only">Restaurant reservations</TableCaption>
                <TableHeader><TableRow><TableHead>Guest</TableHead><TableHead>Guests</TableHead><TableHead>Date &amp; time</TableHead><TableHead>Table</TableHead><TableHead>Source</TableHead><TableHead>Status</TableHead><TableHead className="min-w-44">Actions</TableHead></TableRow></TableHeader>
                <TableBody>{reservations.map((reservation) => <TableRow key={reservation.id}>
                  <TableCell><span className="block font-medium">{reservation.guest_name}</span><span className="block max-w-48 truncate text-xs text-text-secondary">{reservation.phone_number}</span></TableCell>
                  <TableCell>{reservation.guests}</TableCell><TableCell><span className="block whitespace-nowrap">{formatDate(reservation.date || reservation.reservation_date)}</span><span className="text-xs text-text-secondary">{formatTime(reservation.slot || reservation.time)}</span></TableCell>
                  <TableCell>{reservation.table_number || "Unassigned"}</TableCell><TableCell className="capitalize">{{ online: "Online", walk_in: "Walk in" }[String(reservation.source || "").toLowerCase()] || reservation.source || "—"}</TableCell>
                  <TableCell><StatusBadge status={reservation.status} /></TableCell><TableCell><ReservationActions reservation={reservation} onStatusChange={changeStatus} onCancel={cancel} onEdit={openEdit} compact /></TableCell>
                </TableRow>)}</TableBody>
              </Table>
            </ResponsiveTable>
          </div>
          <ul className="space-y-3 md:hidden" aria-label="Reservations">
            {reservations.map((reservation) => <li key={reservation.id}><ReservationCard reservation={reservation} onStatusChange={changeStatus} onCancel={cancel} onEdit={openEdit} /></li>)}
          </ul>
          <div className="flex flex-col gap-3 rounded-card border border-border bg-surface p-3 sm:flex-row sm:items-center sm:justify-between sm:px-4">
            <span className="text-sm text-text-secondary">Page {page}</span>
            <div className="grid grid-cols-2 gap-2 sm:flex"><Button variant="secondary" size="sm" disabled={page <= 1 || isLoading} onClick={() => setPage((current) => Math.max(1, current - 1))}>Previous</Button><Button variant="secondary" size="sm" disabled={!hasMore || isLoading} onClick={() => setPage((current) => current + 1)}>Next</Button></div>
          </div>
        </>}
    </div>

    <Dialog open={showCreateModal} onClose={() => !isSubmitting && setShowCreateModal(false)} title="Create reservation" description="Add a reservation to your restaurant's schedule." size="lg" closeOnEscape={!isSubmitting} closeOnBackdrop={!isSubmitting}>
      {error ? <Alert variant="error" className="mb-4">{error}</Alert> : null}
      <ReservationForm onSubmit={create} onCancel={() => setShowCreateModal(false)} isLoading={isSubmitting} token={accessToken} />
    </Dialog>
    <Dialog open={Boolean(editing)} onClose={() => !isSubmitting && setEditing(null)} title="Edit reservation" description="Changes are checked against current availability before saving." size="lg" closeOnEscape={!isSubmitting} closeOnBackdrop={!isSubmitting}>
      {error ? <Alert variant="error" className="mb-4">{error}</Alert> : null}
      {editing ? <ReservationForm key={editing.id} initialValues={{ guest_name: editing.guest_name, phone_number: editing.phone_number, email: editing.email || "", guests: String(editing.guests), date: editing.date, slot: editing.slot, source: editing.source, special_notes: editing.special_notes || "", table_id: editing.table_id }} tables={tables} reservationId={editing.id} onSubmit={saveEdit} onCancel={() => setEditing(null)} isLoading={isSubmitting} token={accessToken} /> : null}
    </Dialog>
  </PageContainer>;
};

export default Reservations;
