import { useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import Alert from "../../components/Alert.jsx";
import Button from "../../components/Button.jsx";
import Input from "../../components/Input.jsx";
import Textarea from "../../components/Textarea.jsx";
import PageContainer from "../../components/PageContainer.jsx";
import * as widget from "../../services/widgetService.js";

const ReservationManagement = () => {
  const { slug } = useParams();
  const [searchParams] = useSearchParams();
  const [identity, setIdentity] = useState({ reference: searchParams.get("reference") || "", contact_email: "", contact_phone: "" });
  const [requestId, setRequestId] = useState("");
  const [otp, setOtp] = useState("");
  const [nextAction, setNextAction] = useState("view");
  const [reservation, setReservation] = useState(null);
  const [editMode, setEditMode] = useState(false);
  const [form, setForm] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const requestCode = async (action) => {
    setBusy(true); setError(""); setMessage(""); setOtp(""); setNextAction(action);
    try {
      const result = await widget.requestManagementOtp(slug, identity);
      setRequestId(result.request_id);
      if (result.development_otp) setOtp(result.development_otp);
      setMessage(result.message || "If the details match, a verification code has been sent.");
    } catch (cause) { setError(cause.message || "Could not request a verification code."); }
    finally { setBusy(false); }
  };

  const openEdit = async () => {
    setForm({ date: reservation.date, slot: reservation.slot, guests: reservation.guests, guest_name: reservation.guest_name, phone_number: identity.contact_phone, email: identity.contact_email, special_notes: reservation.special_notes || "" });
    setEditMode(true);
    await requestCode("update");
  };

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true); setError(""); setMessage("");
    try {
      const result = await widget.manageReservation(slug, { ...identity, request_id: requestId, otp, action: nextAction, ...(nextAction === "update" ? { reservation: { ...form, guests: Number(form.guests) } } : {}) });
      if (nextAction === "view" || nextAction === "update") {
        setReservation(result); setEditMode(false); setMessage(nextAction === "update" ? "Reservation updated." : "Reservation verified.");
        if (nextAction === "update") setIdentity((current) => ({ ...current, contact_email: result.email, contact_phone: result.phone_number }));
      } else {
        setReservation(result); setMessage("Reservation cancelled.");
      }
      setOtp(""); setRequestId("");
    } catch (cause) { setError(cause.message || "Could not manage this reservation."); }
    finally { setBusy(false); }
  };

  const field = (name, value) => setForm((current) => ({ ...current, [name]: value }));
  const canEdit = reservation && ["PENDING", "CONFIRMED"].includes(String(reservation.status).toUpperCase());

  return <PageContainer className="max-w-2xl py-8">
    <section className="space-y-6 rounded-card border border-border bg-surface p-5 shadow-card sm:p-8">
      <div><h1 className="text-2xl font-semibold">Manage your reservation</h1><p className="mt-2 text-sm text-text-secondary">Verify the contact details used for your booking. We’ll send a one-time code to your phone.</p></div>
      {error ? <Alert variant="error" title="Could not continue">{error}</Alert> : null}
      {message ? <Alert variant="info">{message}</Alert> : null}

      {!reservation ? <>
        <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); requestCode("view"); }}>
          <Input id="booking-reference" label="Reservation reference" value={identity.reference} onChange={(event) => setIdentity((current) => ({ ...current, reference: event.target.value.trim() }))} required autoCapitalize="none" />
          <Input id="booking-email" label="Booking email" type="email" value={identity.contact_email} onChange={(event) => setIdentity((current) => ({ ...current, contact_email: event.target.value }))} required />
          <Input id="booking-phone" label="Booking phone" type="tel" value={identity.contact_phone} onChange={(event) => setIdentity((current) => ({ ...current, contact_phone: event.target.value }))} required />
          <Button type="submit" isLoading={busy}>Send verification code</Button>
        </form>
      </> : <>
        <dl className="grid grid-cols-2 gap-4 text-sm"><div><dt className="text-text-secondary">Status</dt><dd className="font-medium">{reservation.status}</dd></div><div><dt className="text-text-secondary">Guests</dt><dd className="font-medium">{reservation.guests}</dd></div><div><dt className="text-text-secondary">Date</dt><dd className="font-medium">{reservation.date}</dd></div><div><dt className="text-text-secondary">Time</dt><dd className="font-medium">{reservation.slot}</dd></div><div><dt className="text-text-secondary">Name</dt><dd className="font-medium">{reservation.guest_name}</dd></div></dl>
        {canEdit && !editMode ? <div className="flex flex-wrap gap-3"><Button variant="secondary" onClick={openEdit} isLoading={busy}>Edit reservation</Button><Button variant="danger" onClick={() => requestCode("cancel")} isLoading={busy}>Cancel reservation</Button></div> : null}
        {editMode ? <div className="grid gap-4 sm:grid-cols-2"><Input id="edit-date" label="Date" type="date" value={form.date || ""} onChange={(event) => field("date", event.target.value)} /><Input id="edit-time" label="Time" type="time" step="1800" value={form.slot || ""} onChange={(event) => field("slot", event.target.value)} /><Input id="edit-guests" label="Guests" type="number" min="1" value={form.guests || 1} onChange={(event) => field("guests", event.target.value)} /><Input id="edit-name" label="Name" value={form.guest_name || ""} onChange={(event) => field("guest_name", event.target.value)} /><Input id="edit-phone" label="Phone" type="tel" value={form.phone_number || ""} onChange={(event) => field("phone_number", event.target.value)} /><Input id="edit-email" label="Email" type="email" value={form.email || ""} onChange={(event) => field("email", event.target.value)} /><Textarea id="edit-notes" label="Notes" value={form.special_notes || ""} onChange={(event) => field("special_notes", event.target.value)} maxLength={1000} className="sm:col-span-2" /></div> : null}
      </>}

      {requestId ? <form onSubmit={submit} className="flex flex-col gap-3 border-t border-border pt-5 sm:flex-row sm:items-end"><Input id="management-otp" label="Six-digit verification code" inputMode="numeric" autoComplete="one-time-code" value={otp} onChange={(event) => setOtp(event.target.value.replace(/\D/g, "").slice(0, 6))} required pattern="[0-9]{6}" className="flex-1" /><Button type="submit" disabled={otp.length !== 6} isLoading={busy}>{nextAction === "view" ? "Verify reservation" : nextAction === "update" ? "Save changes" : "Confirm cancellation"}</Button></form> : null}
    </section>
  </PageContainer>;
};

export default ReservationManagement;
