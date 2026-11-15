import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import * as widget from "../../services/widgetService.js";
import Alert from "../../components/Alert.jsx";
import Button from "../../components/Button.jsx";
import EmptyState from "../../components/EmptyState.jsx";
import ErrorState from "../../components/ErrorState.jsx";
import Input from "../../components/Input.jsx";
import Loader from "../../components/Loader.jsx";
import Select from "../../components/Select.jsx";
import Textarea from "../../components/Textarea.jsx";

const localDate = (date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

const prettyDate = (date) =>
  new Date(`${date}T12:00:00`).toLocaleDateString(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  });

const formatTime = (time) => (time ? time.slice(0, 5) : "");
const widgetInputClass = "border-slate-500 placeholder:text-slate-600 placeholder:opacity-100 disabled:border-slate-500 disabled:bg-slate-100 disabled:text-slate-700";

const maskPhone = (phone) => {
  if (!phone) return "your phone number";
  const visible = phone.replace(/\D/g, "");
  return `${phone.startsWith("+") ? "+" : ""}••• ••• ${visible.slice(-2)}`;
};

function TimeSlotGrid({ slots, selected, onSelect, loading, error, onRetry }) {
  return (
    <section aria-labelledby="available-times-heading" className="space-y-3">
      <div>
        <h2 id="available-times-heading" className="text-base font-semibold">2. Choose a time</h2>
        <p className="mt-1 text-sm text-text-secondary">Available times for your selected date and party size.</p>
      </div>
      {loading ? (
        <Loader variant="section" size="sm" label="Checking available times…" />
      ) : error ? (
        <ErrorState title="Availability couldn’t be loaded" description={error} onRetry={onRetry} retryLabel="Try again" />
      ) : slots.length ? (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4">
          {slots.map((slot) => {
            const isSelected = selected?.time === slot.time;
            return (
              <button
                key={slot.time}
                type="button"
                aria-pressed={isSelected}
                onClick={() => onSelect(slot)}
                className={`min-h-12 rounded-control border px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 ${isSelected ? "border-brand-700 bg-brand-50 font-bold text-green-900 ring-1 ring-brand-700" : "border-slate-400 bg-surface text-text-primary hover:border-brand-700 hover:bg-brand-50"}`}
              >
                <span className="inline-flex items-center justify-center gap-1.5">
                  {isSelected ? <span aria-hidden="true">✓</span> : null}
                  {formatTime(slot.time)}
                  <span className="sr-only">{isSelected ? "selected" : "available"}</span>
                </span>
              </button>
            );
          })}
        </div>
      ) : (
        <EmptyState title="No times available" description="Try another date or adjust the number of guests to see other options." className="min-h-32 py-6" />
      )}
      {selected ? <p className="text-sm font-medium text-brand-700" role="status">Selected: {formatTime(selected.start_time)}–{formatTime(selected.end_time)}</p> : null}
    </section>
  );
}

export default function BookingWidget() {
  const { slug } = useParams();
  const bookingFormRef = useRef(null);
  const today = useMemo(() => localDate(new Date()), []);
  const latestDate = useMemo(() => localDate(new Date(Date.now() + 30 * 86400000)), []);
  const [restaurant, setRestaurant] = useState(null);
  const [restaurantLoading, setRestaurantLoading] = useState(true);
  const [restaurantError, setRestaurantError] = useState("");
  const [date, setDate] = useState(today);
  const [guests, setGuests] = useState(2);
  const [slots, setSlots] = useState([]);
  const [selected, setSelected] = useState(null);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [slotsError, setSlotsError] = useState("");
  const slotsRequest = useRef(0);
  const [form, setForm] = useState({ guest_name: "", phone_number: "", email: "", special_notes: "" });
  const [otp, setOtp] = useState("");
  const [requestId, setRequestId] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [resendAt, setResendAt] = useState(0);
  const [clockNow, setClockNow] = useState(Date.now());
  const [submitting, setSubmitting] = useState(false);
  const [requestingCode, setRequestingCode] = useState(false);
  const [notice, setNotice] = useState(null);
  const [booking, setBooking] = useState(null);

  const loadRestaurant = useCallback(async () => {
    setRestaurantLoading(true);
    setRestaurantError("");
    try {
      const data = await widget.getWidgetRestaurant(slug);
      setRestaurant(data);
      setGuests((current) => Math.min(current, data.maximum_guests || current));
    } catch (error) {
      setRestaurant(null);
      setRestaurantError(error.message || "Restaurant information is unavailable.");
    } finally {
      setRestaurantLoading(false);
    }
  }, [slug]);

  const loadSlots = useCallback(async () => {
    if (!restaurant) return;
    const request = ++slotsRequest.current;
    setSlotsLoading(true);
    setSlotsError("");
    setSelected(null);
    try {
      const data = await widget.getWidgetSlots(slug, { date, guests });
      if (request === slotsRequest.current) setSlots(data.slots.filter((slot) => slot.is_available));
    } catch (error) {
      if (request === slotsRequest.current) {
        setSlots([]);
        setSlotsError(error.message || "Please try again in a moment.");
      }
    } finally {
      if (request === slotsRequest.current) setSlotsLoading(false);
    }
  }, [date, guests, restaurant, slug]);

  useEffect(() => { loadRestaurant(); }, [loadRestaurant]);
  useEffect(() => { loadSlots(); }, [loadSlots]);
  useEffect(() => {
    if (!otpSent) return undefined;
    const timer = setInterval(() => setClockNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [otpSent]);

  const update = (key) => (event) => setForm((current) => ({ ...current, [key]: event.target.value }));
  const resetOtp = () => {
    setOtp("");
    setOtpSent(false);
    setRequestId("");
    setResendAt(0);
    setNotice(null);
  };

  const requestCode = async (event) => {
    event.preventDefault();
    if (!bookingFormRef.current?.reportValidity()) return;
    setSubmitting(true);
    setRequestingCode(true);
    setNotice(null);
    try {
      const result = await widget.requestWidgetOtp(slug, { email: form.email, phone_number: form.phone_number });
      setRequestId(result.request_id);
      setOtp("");
      setOtpSent(true);
      setResendAt(Date.now() + 60000);
      setClockNow(Date.now());
      setNotice({ variant: "success", text: "A verification code was sent to your phone." });
    } catch (error) {
      setNotice({ variant: "error", text: error.message || "We couldn’t send a code. Check the details and try again." });
    } finally {
      setSubmitting(false);
      setRequestingCode(false);
    }
  };

  const submitBooking = async (event) => {
    event.preventDefault();
    if (!selected) return;
    setSubmitting(true);
    setNotice(null);
    try {
      const data = await widget.createWidgetBooking(slug, { ...form, guests, date, slot: selected.time, otp, request_id: requestId });
      setBooking(data);
    } catch (error) {
      const text = error.message || "We couldn’t complete the reservation. Please review the details and try again.";
      setNotice({ variant: "error", text: error.code === "INVALID_OTP" ? "That code could not be verified. Check it and try again, or request a new code." : text });
      if (error.code === "INVALID_OTP") setOtp("");
      if (error.code === "SLOT_UNAVAILABLE" || error.code === "INVALID_SLOT") {
        setSelected(null);
        await loadSlots();
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (restaurantLoading && !restaurant) return <main className="mx-auto w-full max-w-2xl px-3 py-8 sm:px-6"><Loader label="Loading restaurant…" /></main>;
  if (!restaurant) return <main className="mx-auto w-full max-w-2xl px-3 py-8 sm:px-6"><ErrorState title="Restaurant unavailable" description={restaurantError || "This restaurant could not be found."} onRetry={loadRestaurant} retryLabel="Try again" /></main>;
  if (!restaurant.booking_enabled) return <main className="mx-auto w-full max-w-2xl px-3 py-12 sm:px-6"><Alert variant="info" title="Reservations are temporarily unavailable">This restaurant is not accepting new reservations right now. Please check back later or contact the restaurant.</Alert></main>;

  if (booking) {
    return (
      <main className="mx-auto w-full max-w-2xl px-3 py-5 sm:px-6 sm:py-10">
        <section className="overflow-hidden rounded-card border border-border bg-surface shadow-card">
          <div className="bg-brand-50 px-5 py-8 text-center sm:px-8">
            <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-green-800 text-2xl font-bold text-white" aria-hidden="true">✓</span>
            <p className="mt-4 text-sm font-semibold uppercase tracking-wide text-brand-700">Reservation confirmed</p>
            <h1 className="mt-2">You’re booked at {restaurant.name}</h1>
            <p className="mt-2 text-sm text-text-secondary">Your table reservation has been successfully created.</p>
          </div>
          <div className="p-5 sm:p-8">
            <dl className="grid grid-cols-[minmax(6rem,auto)_1fr] gap-x-4 gap-y-4 text-sm sm:gap-x-8">
              <dt className="text-text-secondary">Date</dt><dd>{prettyDate(booking.date)}</dd>
              <dt className="text-text-secondary">Time</dt><dd>{formatTime(booking.slot)} – {formatTime(booking.reservation_end?.slice(11, 16))}</dd>
              <dt className="text-text-secondary">Guests</dt><dd>{booking.guests}</dd>
              <dt className="text-text-secondary">Name</dt><dd>{form.guest_name}</dd>
              <dt className="text-text-secondary">Phone</dt><dd>{maskPhone(form.phone_number)}</dd>
            </dl>
            <Alert variant="success" className="mt-6">Keep this reservation reference: <strong className="break-all">{booking.booking_reference}</strong>. You’ll need it, your email, and phone to view or manage this booking.</Alert>
            <a className="mt-4 inline-flex text-sm font-medium text-brand-700 underline underline-offset-2" href={`/manage/${encodeURIComponent(slug)}`}>View, update, or cancel this reservation</a>
          </div>
        </section>
      </main>
    );
  }

  const resendSeconds = Math.max(0, Math.ceil((resendAt - clockNow) / 1000));

  return (
    <main className="mx-auto w-full max-w-6xl px-3 py-4 sm:px-6 sm:py-8">
      <section className="overflow-hidden rounded-2xl border border-border bg-surface shadow-card">
        <header className="relative overflow-hidden bg-slate-950 px-5 py-7 text-white sm:px-8 sm:py-9">
          <div className="pointer-events-none absolute -right-12 -top-24 h-64 w-64 rounded-full border border-white/10" aria-hidden="true" />
          <div className="pointer-events-none absolute -right-4 -top-16 h-48 w-48 rounded-full border border-white/10" aria-hidden="true" />
          <div className="relative max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-emerald-300">A seat is waiting</p>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight text-white sm:text-4xl">{restaurant.name}</h1>
            <p className="mt-3 text-sm text-slate-300">Reserve directly with the restaurant. Operating hours: {formatTime(restaurant.opening_time)} – {formatTime(restaurant.closing_time)}</p>
          </div>
        </header>

        <form ref={bookingFormRef} onSubmit={submitBooking} className="grid min-w-0 lg:grid-cols-[0.92fr_1.08fr]">
          <aside className="space-y-6 border-b border-border bg-surface-muted p-4 sm:p-7 lg:border-b-0 lg:border-r">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand-700">01 / Pick your visit</p>
              <h2 className="mt-1 text-xl">When should we expect you?</h2>
              <p className="mt-1 text-sm text-text-secondary">Choose a date and party size to see live availability.</p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
              <Input id="booking-date" label="Date" type="date" required min={today} max={latestDate} value={date} inputClassName={widgetInputClass} onChange={(event) => setDate(event.target.value)} />
              <Select id="booking-guests" label="Party size" value={guests} onChange={(event) => setGuests(Number(event.target.value))}>
                {Array.from({ length: restaurant.maximum_guests }, (_, index) => <option key={index + 1} value={index + 1}>{index + 1} {index === 0 ? "guest" : "guests"}</option>)}
              </Select>
            </div>
            <div className="rounded-xl border border-border bg-white p-4">
              <div className="mb-4 flex items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-text-secondary">Your time</p>
                  <p className="mt-1 font-semibold">{prettyDate(date)}</p>
                </div>
                <span className="rounded-full bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-700">{guests} {guests === 1 ? "guest" : "guests"}</span>
              </div>
              <TimeSlotGrid slots={slots} selected={selected} onSelect={setSelected} loading={slotsLoading} error={slotsError} onRetry={loadSlots} />
            </div>
          </aside>

          <div className="min-w-0 p-4 sm:p-7">
            <div className="mb-6">
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand-700">02 / Make it yours</p>
              <h2 className="mt-1 text-xl">Who’s joining us?</h2>
              <p className="mt-1 text-sm text-text-secondary">Add your details, then verify your phone to finish booking.</p>
            </div>

            <div className="space-y-4">
              <Input id="guest-name" label="Full name" autoComplete="name" required maxLength={120} value={form.guest_name} inputClassName={widgetInputClass} onChange={update("guest_name")} />
              <Input id="guest-email" label="Email address" type="email" autoComplete="email" required maxLength={255} value={form.email} inputClassName={widgetInputClass} onChange={(event) => { update("email")(event); resetOtp(); }} />
              <div className="grid min-w-0 grid-cols-2 gap-2 sm:gap-3">
                <div className="min-w-0 space-y-2">
                  <Input id="guest-phone" label="Phone number" type="tel" autoComplete="tel" required maxLength={30} placeholder="+1 415 555 2671" hint="Include country code." value={form.phone_number} inputClassName={widgetInputClass} onChange={(event) => { update("phone_number")(event); resetOtp(); }} />
                  <Button variant={otpSent ? "secondary" : "primary"} className={`w-full px-2 text-xs sm:px-3 sm:text-sm ${otpSent ? "border-slate-400 disabled:bg-slate-200 disabled:text-slate-700 disabled:opacity-100" : "bg-green-800 text-white hover:bg-green-900 disabled:bg-slate-200 disabled:text-slate-700 disabled:opacity-100"}`} type="button" disabled={!selected || !form.phone_number || !form.email || submitting || (otpSent && resendSeconds > 0)} isLoading={requestingCode} onClick={requestCode}>
                    {otpSent ? (resendSeconds ? `Resend · ${resendSeconds}s` : "Resend code") : "Send code"}
                  </Button>
                </div>
                <div className="min-w-0 space-y-2">
                  <Input id="booking-otp" label="Verification code" type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required disabled={!otpSent} placeholder={otpSent ? "6-digit code" : "Code appears here"} hint={otpSent ? `Sent to ${maskPhone(form.phone_number)}. Enter 6 digits.` : "A code will be sent to this phone."} value={otp} inputClassName={widgetInputClass} onChange={(event) => setOtp(event.target.value.replace(/\D/g, "").slice(0, 6))} />
                  {otpSent ? <p className="text-xs font-medium text-brand-700" role="status">✓ Code sent · enter it to confirm</p> : <p className="text-xs text-text-secondary">Waiting for code</p>}
                </div>
              </div>
              <Textarea id="special-notes" label="Anything we should know?" maxLength={1000} rows={3} hint="Optional" value={form.special_notes} onChange={update("special_notes")} />
            </div>

            {notice ? <Alert variant={notice.variant} className="mt-5">{notice.text}</Alert> : null}

            <div className="mt-7 border-t border-border pt-5">
              <div className="mb-4 flex items-start justify-between gap-4 text-sm">
                <div>
                  <p className="font-semibold">{selected ? `${formatTime(selected.time)} · ${guests} ${guests === 1 ? "guest" : "guests"}` : "Choose a time to continue"}</p>
                  <p className="mt-1 text-text-secondary">{selected ? prettyDate(date) : "Your selected time will appear here."}</p>
                </div>
                <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-medium ${otpSent && otp.length === 6 ? "bg-brand-50 text-brand-700" : "bg-surface-muted text-text-secondary"}`}>
                  {otpSent && otp.length === 6 ? "Ready to book" : "Phone verification required"}
                </span>
              </div>
              <Button type="submit" size="lg" className="w-full bg-green-800 hover:bg-green-900 disabled:bg-slate-200 disabled:text-slate-700 disabled:opacity-100" disabled={!selected || slotsLoading || Boolean(slotsError) || !otpSent || otp.length !== 6} isLoading={submitting && !requestingCode}>
                Confirm reservation
              </Button>
              <p className="mt-3 text-center text-xs text-text-secondary">For changes or cancellation, please contact the restaurant.</p>
            </div>
          </div>
        </form>
      </section>
    </main>
  );
}
