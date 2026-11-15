import { useState } from "react";
import Button from "../../../components/Button.jsx";
import Alert from "../../../components/Alert.jsx";
import ConfirmationDialog from "../../../components/ConfirmationDialog.jsx";
import { platformAdminRequest } from "../../../services/platformAdminService.js";
import { isRestaurantActive } from "./adminUtils.js";

const RestaurantStatusControl = ({ restaurant, token, onChanged }) => {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const active = isRestaurantActive(restaurant.is_active);
  const nextActive = !active;
  const confirm = async () => {
    if (busy) return;
    setBusy(true); setError(""); setSuccess("");
    try {
      await platformAdminRequest(`/restaurants/${encodeURIComponent(restaurant.slug)}/status`, token, { method: "PATCH", body: { active: nextActive } });
      setOpen(false);
      setSuccess(`${restaurant.name} ${nextActive ? "activated" : "deactivated"}.`);
      await onChanged?.();
    } catch (exception) { setError(exception.message || "Could not update restaurant status"); }
    finally { setBusy(false); }
  };
  return <div className="space-y-2">
    <Button size="sm" variant={active ? "outline" : "secondary"} onClick={() => { setError(""); setSuccess(""); setOpen(true); }}>{active ? "Deactivate" : "Activate"}</Button>
    {success ? <Alert variant="success" className="max-w-sm">{success}</Alert> : null}
    {error && !open ? <Alert variant="error" className="max-w-sm">{error}</Alert> : null}
    <ConfirmationDialog open={open} onClose={() => !busy && setOpen(false)} onConfirm={confirm} loading={busy} title={`${nextActive ? "Activate" : "Deactivate"} restaurant?`}
      description={`${nextActive ? "Activate" : "Deactivate"} ${restaurant.name}? ${nextActive ? "The restaurant account will be active on Bookdine." : "The restaurant account will become inactive on Bookdine."}`}
      confirmLabel={nextActive ? "Activate restaurant" : "Deactivate restaurant"} variant={nextActive ? "primary" : "danger"} />
  </div>;
};
export default RestaurantStatusControl;
