import { useEffect, useState } from "react";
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
  const [identity, setIdentity] = useState({ reference: searchParams.get("reference") || "", contact_phone: "" });
  const [requestId, setRequestId] = useState("");
  const [otp, setOtp] = useState("");
  const [token, setToken] = useState(() => sessionStorage.getItem(`reservation-management:${slug}`) || "");
  const [reservation, setReservation] = useState(null);
  const [editMode, setEditMode] = useState(false);
  const [form, setForm] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (!token) return;
    widget.getManagedReservation(slug, token).then(setReservation).catch(() => {
      sessionStorage.removeItem(`reservation-management:${slug}`); setToken(""); setReservation(null); setEditMode(false);
      setError("Your reservation session expired. Request a new verification code to continue.");
    });
  }, [slug, token]);

  const handleManagementError = (cause, fallback) => {
    if (cause.status === 401 || cause.code === "MANAGEMENT_SESSION_EXPIRED") {
      sessionStorage.removeItem(`reservation-management:${slug}`);
      setToken(""); setReservation(null); setEditMode(false); setRequestId(""); setOtp("");
      setError("Your reservation session expired. Request a new verification code to continue.");
      return;
    }
    setError(cause.message || fallback);
  };

  const requestCode = async () => {
    setBusy(true); setError(""); setMessage(""); setOtp("");
    try {
      const result = await widget.requestManagementOtp(slug, identity);
      setRequestId(result.request_id);
      if (result.development_otp) setOtp(result.development_otp);
      setMessage(result.message || "If the details match, a verification code has been sent.");
    } catch (cause) { setError(cause.message || "Could not request a verification code."); }
    finally { setBusy(false); }
  };

  const verify = async (event) => {
    event.preventDefault(); setBusy(true); setError("");
    try {
      const result = await widget.verifyManagementOtp(slug, { ...identity, request_id: requestId, otp });
      setToken(result.token); sessionStorage.setItem(`reservation-management:${slug}`, result.token);
      setReservation(result.reservation); setRequestId(""); setOtp(""); setMessage("Reservation verified.");
    } catch (cause) { setError(cause.message || "Could not verify this reservation."); }
    finally { setBusy(false); }
  };

  const openEdit = () => {
    setForm({ date: reservation.date, slot: reservation.slot, guests: reservation.guests, guest_name: reservation.guest_name, phone_number: reservation.phone_number, email: reservation.email, special_notes: reservation.special_notes || "" });
    setEditMode(true);
  };
  const submitEdit = async () => {
    setBusy(true); setError("");
    try { setReservation(await widget.updateManagedReservation(slug, token, { ...form, guests: Number(form.guests) })); setEditMode(false); setMessage("Your reservation was updated and the restaurant was notified."); }
    catch (cause) { handleManagementError(cause, "Could not update this reservation."); }
    finally { setBusy(false); }
  };
  const cancel = async () => {
    if (!window.confirm("Once cancelled, the restaurant will be notified and your table released. Cancellation may not be reversible. A new reservation is subject to availability and restaurant policies. You may cancel up to one hour before your reservation.")) return;
    setBusy(true); setError("");
    try { setReservation(await widget.cancelManagedReservation(slug, token)); setMessage("Reservation cancelled. The restaurant was notified."); }
    catch (cause) { handleManagementError(cause, "Could not cancel this reservation."); }
    finally { setBusy(false); }
  };
  const endSession = async () => { await widget.revokeManagementSession(slug, token).catch(() => {}); sessionStorage.removeItem(`reservation-management:${slug}`); setToken(""); setReservation(null); };
  const field = (name, value) => setForm((current) => ({ ...current, [name]: value }));
  const canEdit = reservation && ["PENDING", "CONFIRMED"].includes(String(reservation.status).toUpperCase());

  return <PageContainer className="max-w-2xl py-8"><section className="space-y-6 rounded-card border border-border bg-surface p-5 shadow-card sm:p-8">
    <div><h1 className="text-2xl font-semibold">Manage your reservation</h1><p className="mt-2 text-sm text-text-secondary">Verify the phone number used for your booking. Your access is limited to this reservation and expires after 30 minutes.</p></div>
    {error ? <Alert variant="error" title="Could not continue">{error}</Alert> : null}{message ? <Alert variant="info">{message}</Alert> : null}
    {!reservation ? <>
      <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); requestCode(); }}>
        <Input id="booking-reference" label="Reservation reference" value={identity.reference} onChange={(event) => setIdentity((current) => ({ ...current, reference: event.target.value.trim() }))} required autoCapitalize="none" />
        <Input id="booking-phone" label="Booking phone" type="tel" value={identity.contact_phone} onChange={(event) => setIdentity((current) => ({ ...current, contact_phone: event.target.value }))} required />
        <Button type="submit" isLoading={busy}>Send verification code</Button>
      </form>
      {requestId ? <form onSubmit={verify} className="flex flex-col gap-3 border-t border-border pt-5 sm:flex-row sm:items-end"><Input id="management-otp" label="Six-digit verification code" inputMode="numeric" autoComplete="one-time-code" value={otp} onChange={(event) => setOtp(event.target.value.replace(/\D/g, "").slice(0, 6))} required pattern="[0-9]{6}" className="flex-1" /><Button type="submit" disabled={otp.length !== 6} isLoading={busy}>Verify reservation</Button><Button type="button" variant="secondary" onClick={requestCode} isLoading={busy}>Resend</Button></form> : null}
    </> : <>
      <dl className="grid grid-cols-2 gap-4 text-sm">{reservation.restaurant_name ? <div className="col-span-2"><dt className="text-text-secondary">Restaurant</dt><dd className="font-medium">{reservation.restaurant_name}</dd></div> : null}<div><dt className="text-text-secondary">Reference</dt><dd className="font-medium">{identity.reference}</dd></div><div><dt className="text-text-secondary">Status</dt><dd className="font-medium">{reservation.status}</dd></div><div><dt className="text-text-secondary">Guests</dt><dd className="font-medium">{reservation.guests}</dd></div><div><dt className="text-text-secondary">Date</dt><dd className="font-medium">{reservation.date}</dd></div><div><dt className="text-text-secondary">Time</dt><dd className="font-medium">{reservation.slot}</dd></div><div><dt className="text-text-secondary">Name</dt><dd className="font-medium">{reservation.guest_name}</dd></div>{reservation.special_notes ? <div className="col-span-2"><dt className="text-text-secondary">Notes</dt><dd className="font-medium">{reservation.special_notes}</dd></div> : null}</dl>
      {canEdit && !editMode ? <div className="flex flex-wrap gap-3"><Button variant="secondary" onClick={openEdit}>Edit reservation</Button><Button variant="danger" onClick={cancel} isLoading={busy}>Cancel reservation</Button></div> : null}
      {editMode ? <div className="space-y-4"><p className="text-sm text-text-secondary">Changes are updated directly in your reservation and shared with the restaurant. Review your updated details before saving.</p><div className="grid gap-4 sm:grid-cols-2"><Input id="edit-date" label="Date" type="date" value={form.date || ""} onChange={(event) => field("date", event.target.value)} /><Input id="edit-time" label="Time" type="time" step="1800" value={form.slot || ""} onChange={(event) => field("slot", event.target.value)} /><Input id="edit-guests" label="Guests" type="number" min="1" value={form.guests || 1} onChange={(event) => field("guests", event.target.value)} /><Input id="edit-name" label="Name" value={form.guest_name || ""} onChange={(event) => field("guest_name", event.target.value)} /><Input id="edit-phone" label="Phone" type="tel" value={form.phone_number || ""} onChange={(event) => field("phone_number", event.target.value)} /><Input id="edit-email" label="Email" type="email" value={form.email || ""} onChange={(event) => field("email", event.target.value)} /><Textarea id="edit-notes" label="Notes" value={form.special_notes || ""} onChange={(event) => field("special_notes", event.target.value)} maxLength={1000} className="sm:col-span-2" /></div><div className="flex gap-3"><Button onClick={submitEdit} isLoading={busy}>Save changes</Button><Button variant="secondary" onClick={() => setEditMode(false)}>Keep current details</Button></div></div> : null}
      <Button variant="secondary" onClick={endSession}>End secure session</Button>
    </>}
  </section></PageContainer>;
};

export default ReservationManagement;
