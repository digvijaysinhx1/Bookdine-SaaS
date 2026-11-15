import ReservationActions from "./ReservationActions.jsx";
import StatusBadge from "./StatusBadge.jsx";

const formatTime = (timeString) => {
  const time = String(timeString || "").includes("T") ? String(timeString).slice(11, 16) : String(timeString || "").slice(0, 5);
  const [hours, minutes] = time.split(":");
  const hour = Number.parseInt(hours, 10);
  if (!Number.isFinite(hour) || !minutes) return timeString || "—";
  return `${hour % 12 || 12}:${minutes} ${hour >= 12 ? "PM" : "AM"}`;
};
const formatDate = (dateString) => {
  if (!dateString) return "—";
  const date = new Date(`${String(dateString).slice(0, 10)}T12:00:00`);
  return Number.isNaN(date.getTime()) ? String(dateString) : date.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", year: "numeric" });
};

const ReservationCard = ({ reservation, onStatusChange, onCancel, onEdit }) => <article className="rounded-card border border-border bg-surface p-4 shadow-card sm:p-5">
  <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
    <div className="min-w-0 flex-1 space-y-3">
      <div className="flex flex-wrap items-center gap-2"><h2 className="truncate text-base font-semibold text-text-primary">{reservation.guest_name}</h2><StatusBadge status={reservation.status} /></div>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-3">
        <div><dt className="text-xs text-text-secondary">Phone</dt><dd className="break-all font-medium text-text-primary">{reservation.phone_number || "—"}</dd></div>
        <div><dt className="text-xs text-text-secondary">Guests</dt><dd className="font-medium text-text-primary">{reservation.guests}</dd></div>
        <div><dt className="text-xs text-text-secondary">Table</dt><dd className="font-medium text-text-primary">{reservation.table_number || "Unassigned"}</dd></div>
        <div><dt className="text-xs text-text-secondary">Date</dt><dd className="font-medium text-text-primary">{formatDate(reservation.date || reservation.reservation_date)}</dd></div>
        <div><dt className="text-xs text-text-secondary">Time</dt><dd className="font-medium text-text-primary">{formatTime(reservation.slot || reservation.time)}</dd></div>
        <div><dt className="text-xs text-text-secondary">Source</dt><dd className="font-medium capitalize text-text-primary">{{ online: "Online", walk_in: "Walk in" }[String(reservation.source || "").toLowerCase()] || reservation.source || "—"}</dd></div>
      </dl>
      {reservation.special_notes ? <div className="rounded-control bg-surface-muted px-3 py-2 text-sm"><p className="text-xs font-medium text-text-secondary">Notes</p><p className="mt-1 whitespace-pre-wrap text-text-primary">{reservation.special_notes}</p></div> : null}
    </div>
    <ReservationActions reservation={reservation} onStatusChange={onStatusChange} onCancel={onCancel} onEdit={onEdit} />
  </div>
</article>;

export default ReservationCard;
