import { useState } from "react";
import Button from "./Button.jsx";
import ConfirmationDialog from "./ConfirmationDialog.jsx";

const ReservationActions = ({ reservation, onStatusChange, onCancel, onEdit, compact = false }) => {
  const status = String(reservation.status || "").toLowerCase();
  const [busy, setBusy] = useState(false);
  const [confirmation, setConfirmation] = useState(null);
  const runStatusChange = async (nextStatus) => {
    setBusy(true);
    try { await onStatusChange?.(reservation.id, nextStatus); }
    finally { setBusy(false); }
  };
  const confirmAction = async () => {
    if (!confirmation) return;
    setBusy(true);
    try {
      if (confirmation.type === "cancel") await onCancel?.(reservation.id);
      else await onStatusChange?.(reservation.id, confirmation.status);
      setConfirmation(null);
    } finally { setBusy(false); }
  };

  if (!onStatusChange && !onCancel && !onEdit) return null;
  if (["completed", "cancelled", "no_show"].includes(status)) return <span className="text-xs text-text-secondary">No actions available</span>;
  return <>
    <div className={`flex ${compact ? "flex-wrap" : "flex-col"} gap-2`}>
      {onEdit && ["pending", "confirmed"].includes(status) ? <Button size="sm" variant="outline" onClick={() => onEdit(reservation)} disabled={busy} className={compact ? "min-h-9" : "w-full"}>Edit</Button> : null}
      {status === "confirmed" ? <>
        <Button size="sm" variant="secondary" aria-label={`Mark ${reservation.guest_name} as seated`} onClick={() => runStatusChange("seated")} disabled={busy} className={compact ? "min-h-9" : "w-full"}>Mark seated</Button>
        <Button size="sm" variant="outline" aria-label={`Mark ${reservation.guest_name} as no-show`} onClick={() => setConfirmation({ type: "status", status: "no_show" })} disabled={busy} className={compact ? "min-h-9" : "w-full"}>No show</Button>
        <Button size="sm" variant="danger" aria-label={`Cancel reservation for ${reservation.guest_name}`} onClick={() => setConfirmation({ type: "cancel" })} disabled={busy} className={compact ? "min-h-9" : "w-full"}>Cancel</Button>
      </> : null}
      {status === "seated" ? <Button size="sm" variant="secondary" aria-label={`Mark ${reservation.guest_name} as completed`} onClick={() => runStatusChange("completed")} disabled={busy} className={compact ? "min-h-9" : "w-full"}>Mark completed</Button> : null}
    </div>
    <ConfirmationDialog open={Boolean(confirmation)} onClose={() => !busy && setConfirmation(null)} onConfirm={confirmAction} loading={busy}
      title={confirmation?.type === "cancel" ? "Cancel reservation?" : "Mark as no-show?"}
      description={confirmation?.type === "cancel" ? `Cancel the reservation for ${reservation.guest_name}?` : `Record ${reservation.guest_name} as a no-show?`}
      confirmLabel={confirmation?.type === "cancel" ? "Cancel reservation" : "Mark no-show"} variant="danger" />
  </>;
};
export default ReservationActions;
