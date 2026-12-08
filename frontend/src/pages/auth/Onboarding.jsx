import { useCallback, useEffect, useMemo, useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import Button from "../../components/Button.jsx";
import ErrorMessage from "../../components/ErrorMessage.jsx";
import Loader from "../../components/Loader.jsx";
import { useAuth } from "../../hooks/useAuth.js";
import { createTable, getTables } from "../../services/tableService.js";
import { completeOnboarding, getOnboardingStatus, saveBookingSettings, saveHours, saveRestaurant } from "../../services/onboardingService.js";

const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const DEFAULT_HOURS = DAY_NAMES.map((day, day_of_week) => ({ day, day_of_week, opening_time: "09:00", closing_time: "22:00", is_closed: day_of_week === 0 }));
const STEPS = ["Restaurant", "Hours", "Bookings", "Tables", "Subscription", "Review"];
const blankRestaurant = { name: "", slug: "", email: "", phone: "", address: "", timezone: "Asia/Kolkata" };

const Onboarding = () => {
  const navigate = useNavigate();
  const { accessToken } = useAuth();
  const [data, setData] = useState(null);
  const [step, setStep] = useState(0);
  const [restaurant, setRestaurant] = useState(blankRestaurant);
  const [hours, setHours] = useState(DEFAULT_HOURS);
  const [booking, setBooking] = useState({ maximum_guests: 10, booking_enabled: true, email_confirmation: true });
  const [tables, setTables] = useState([]);
  const [table, setTable] = useState({ table_number: "1", capacity: 4 });
  const [busy, setBusy] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    const response = await getOnboardingStatus(accessToken);
    setData(response.data);
    const current = response.data;
    setRestaurant({ name: current.restaurant.name || "", slug: current.restaurant.slug || "", email: current.restaurant.email || "", phone: current.restaurant.phone || "", address: current.restaurant.address || "", timezone: current.restaurant.timezone || "Asia/Kolkata" });
    if (current.weekly_hours.every(Boolean)) setHours(current.weekly_hours);
    setBooking({ maximum_guests: current.restaurant.max_guest || 10, booking_enabled: current.restaurant.booking_enabled !== false, email_confirmation: current.restaurant.email_confirmation !== false });
    const loadedTables = await getTables(accessToken);
    setTables(loadedTables);
    const hasRestaurant = Boolean(current.restaurant.name && current.restaurant.slug && current.restaurant.email && current.restaurant.phone && current.restaurant.address);
    setStep(!hasRestaurant ? 0 : current.weekly_hours.some((item) => !item) ? 1 : !loadedTables.length ? 3 : 4);
  }, [accessToken]);

  useEffect(() => { refresh().catch((exception) => setError(exception.message || "Could not load onboarding." )).finally(() => setBusy(false)); }, [refresh]);
  const tableCapacity = useMemo(() => tables.reduce((sum, item) => sum + Number(item.capacity || 0), 0), [tables]);
  const updateRestaurant = (key, value) => setRestaurant((current) => ({ ...current, [key]: value }));

  const next = async () => {
    setError(""); setSaving(true);
    try {
      if (step === 0) await saveRestaurant(accessToken, restaurant);
      if (step === 1) await saveHours(accessToken, hours);
      if (step === 2) await saveBookingSettings(accessToken, booking);
      if (step === 3) await refresh();
      setStep((current) => Math.min(current + 1, STEPS.length - 1));
    } catch (exception) { setError(exception.message || "Could not save this step. Review the fields and try again."); }
    finally { setSaving(false); }
  };
  const addTable = async () => {
    setError(""); setSaving(true);
    try { await createTable(accessToken, { table_number: String(table.table_number).trim(), capacity: Number(table.capacity), location: "Indoor", is_active: true }); setTable((current) => ({ table_number: String(Number(current.table_number) + 1), capacity: current.capacity })); await refresh(); }
    catch (exception) { setError(exception.message || "Could not create the table. Check your plan limit and table details."); }
    finally { setSaving(false); }
  };
  const finish = async () => {
    setError(""); setSaving(true);
    try { await completeOnboarding(accessToken); navigate("/dashboard", { replace: true }); }
    catch (exception) { setError(exception.message || "Could not complete onboarding."); }
    finally { setSaving(false); }
  };

  if (busy) return <div className="flex min-h-screen items-center justify-center"><Loader label="Loading setup…" /></div>;
  if (!data) return <main className="mx-auto max-w-xl p-6">{error && <ErrorMessage title="Unable to load onboarding" message={error} />}</main>;
  if (data.completed) return <Navigate to="/dashboard" replace />;

  const plan = data.subscription;
  const planName = plan?.plan?.name || "Starter";
  const price = plan?.plan?.slug === "enterprise" ? "Custom Plan / Managed by Bookdine" : plan?.pricing?.amount_minor != null ? `${plan.pricing.currency} ${(plan.pricing.amount_minor / 100).toLocaleString("en-IN")} / ${plan.billing_interval}` : "Included with your current plan";
  const entitlementLimit = data.entitlements?.max_tables?.value;
  const bookingWindow = data.entitlements?.booking_window_days?.value;

  return <main className="mx-auto min-h-screen max-w-3xl px-4 py-8 sm:px-6">
    <header className="mb-8"><p className="text-sm font-semibold text-brand-700">BOOKDINE SETUP</p><h1 className="mt-2 text-2xl font-bold text-text-primary">Set up your restaurant</h1><p className="mt-1 text-sm text-text-secondary">Your progress saves as you go. You can leave and return to finish later.</p></header>
    <nav aria-label="Onboarding progress" className="mb-8 grid grid-cols-3 gap-2 sm:grid-cols-6">{STEPS.map((label, index) => <div key={label} aria-current={step === index ? "step" : undefined} className={`rounded-control px-2 py-2 text-center text-xs ${index === step ? "bg-brand-700 text-white" : index < step ? "bg-brand-50 text-brand-800" : "bg-surface-muted text-text-secondary"}`}><span className="block font-semibold">{index + 1}</span>{label}</div>)}</nav>
    {error && <ErrorMessage title="Could not save changes" message={error} className="mb-5" />}
    <section className="rounded-2xl border border-border bg-surface p-5 shadow-sm sm:p-7">
      {step === 0 && <><h2 className="text-lg font-semibold">Restaurant information</h2><p className="mb-5 mt-1 text-sm text-text-secondary">These details appear on your public booking page.</p><div className="grid gap-4 sm:grid-cols-2">{[["name","Restaurant name"],["slug","Public URL slug"],["email","Contact email"],["phone","Contact phone"]].map(([key,label])=><label key={key} className="text-sm font-medium">{label}<input required maxLength={key === "name" ? 120 : 200} type={key === "email" ? "email" : "text"} value={restaurant[key]} onChange={(event)=>updateRestaurant(key,event.target.value)} className="mt-1 block w-full rounded-control border border-border bg-white px-3 py-2" /></label>)}<label className="text-sm font-medium sm:col-span-2">Address<input required maxLength="300" value={restaurant.address} onChange={(event)=>updateRestaurant("address",event.target.value)} className="mt-1 block w-full rounded-control border border-border bg-white px-3 py-2" /></label><label className="text-sm font-medium sm:col-span-2">Restaurant timezone<input required list="restaurant-timezones" value={restaurant.timezone} onChange={(event)=>updateRestaurant("timezone",event.target.value)} className="mt-1 block w-full rounded-control border border-border bg-white px-3 py-2" /><datalist id="restaurant-timezones"><option value="Asia/Kolkata"/><option value="Asia/Dubai"/><option value="Europe/London"/><option value="America/New_York"/><option value="America/Los_Angeles"/></datalist></label></div><p className="mt-3 text-xs text-text-secondary">Slug must be unique and uses letters, numbers, and hyphens. Timezone controls local booking times.</p></>}
      {step === 1 && <><h2 className="text-lg font-semibold">Operating hours</h2><p className="mb-4 mt-1 text-sm text-text-secondary">Choose the hours customers can book on each day.</p><div className="space-y-3">{hours.map((item,index)=><div key={item.day_of_week} className="grid items-center gap-3 rounded-control border border-border p-3 sm:grid-cols-[6rem_5rem_1fr_1fr] sm:gap-4"><strong className="text-sm">{item.day}</strong><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={item.is_closed} onChange={(event)=>setHours((all)=>all.map((row,i)=>i===index?{...row,is_closed:event.target.checked}:row))} /> Closed</label><label className="text-xs text-text-secondary">Opens<input aria-label={`${item.day} opening time`} type="time" disabled={item.is_closed} value={item.opening_time} onChange={(event)=>setHours((all)=>all.map((row,i)=>i===index?{...row,opening_time:event.target.value}:row))} className="mt-1 block w-full rounded-control border border-border p-2 text-sm" /></label><label className="text-xs text-text-secondary">Closes<input aria-label={`${item.day} closing time`} type="time" disabled={item.is_closed} value={item.closing_time} onChange={(event)=>setHours((all)=>all.map((row,i)=>i===index?{...row,closing_time:event.target.value}:row))} className="mt-1 block w-full rounded-control border border-border p-2 text-sm" /></label></div>)}</div></>}
      {step === 2 && <><h2 className="text-lg font-semibold">Booking settings</h2><p className="mb-5 mt-1 text-sm text-text-secondary">Set guest capacity and reservation notification preferences.</p><label className="block max-w-xs text-sm font-medium">Maximum guests per reservation<input type="number" min="1" max="15" value={booking.maximum_guests} onChange={(event)=>setBooking((current)=>({...current,maximum_guests:Number(event.target.value)}))} className="mt-1 block w-full rounded-control border border-border px-3 py-2" /></label><div className="mt-5 space-y-3 text-sm"><label className="flex items-center gap-2"><input type="checkbox" checked={booking.booking_enabled} onChange={(event)=>setBooking((current)=>({...current,booking_enabled:event.target.checked}))} /> Accept reservations when setup is complete</label><label className="flex items-center gap-2"><input type="checkbox" checked={booking.email_confirmation} onChange={(event)=>setBooking((current)=>({...current,email_confirmation:event.target.checked}))} /> Send email booking confirmations</label></div><div className="mt-4 rounded-control bg-surface-muted p-3 text-sm"><p>Booking window: {bookingWindow ? `${bookingWindow} days` : "Set by your subscription"}</p><p className="mt-1">Customer cancellations and edits are available up to one hour before the reservation.</p></div></>}
      {step === 3 && <><h2 className="text-lg font-semibold">Set up tables</h2><p className="mb-4 mt-1 text-sm text-text-secondary">Create tables now or skip this step and add them from your dashboard later. Plan capacity is enforced when you add tables.</p><div className="mb-4 rounded-control bg-surface-muted p-3 text-sm">{tables.length} tables · {tableCapacity} total seats{entitlementLimit != null ? ` · Plan limit ${entitlementLimit}` : ""}</div><div className="flex flex-wrap items-end gap-3"><label className="text-sm">Table name or number<input value={table.table_number} onChange={(event)=>setTable((current)=>({...current,table_number:event.target.value}))} className="mt-1 block rounded-control border border-border px-3 py-2" /></label><label className="text-sm">Capacity<input type="number" min="1" value={table.capacity} onChange={(event)=>setTable((current)=>({...current,capacity:event.target.value}))} className="mt-1 block w-28 rounded-control border border-border px-3 py-2" /></label><Button type="button" onClick={addTable} disabled={saving}>Add table</Button>{tables.length === 0 ? <Button type="button" variant="secondary" disabled={saving} onClick={()=>setStep(4)}>Skip for now</Button> : null}</div><ul className="mt-5 divide-y divide-border">{tables.map((item)=><li key={item.id} className="py-2 text-sm">Table {item.table_number} · seats {item.capacity}</li>)}</ul></>}
      {step === 4 && <><h2 className="text-lg font-semibold">Your subscription</h2><p className="mb-5 mt-1 text-sm text-text-secondary">Your current plan and limits come from your Bookdine subscription.</p><dl className="grid gap-4 sm:grid-cols-2">{[["Plan",planName],["Billing interval",plan?.billing_interval || "Monthly"],["Price",price],["Status",plan?.status || "Active"]].map(([label,value])=><div key={label} className="rounded-control border border-border p-4"><dt className="text-xs text-text-secondary">{label}</dt><dd className="mt-1 font-medium capitalize">{value}</dd></div>)}</dl><p className="mt-4 text-sm text-text-secondary">Major limits and features are managed by your plan. Plan changes remain available in Subscription settings.</p></>}
      {step === 5 && <><h2 className="text-lg font-semibold">Review your setup</h2><div className="mt-4 space-y-5 text-sm"><div><h3 className="font-semibold">Restaurant</h3><p>{restaurant.name} · /book/{restaurant.slug}</p></div><div><h3 className="font-semibold">Operating hours</h3><p>{hours.map((item)=>`${item.day.slice(0,3)} ${item.is_closed?"Closed":`${item.opening_time}–${item.closing_time}`}`).join(" · ")}</p></div><div><h3 className="font-semibold">Bookings</h3><p>Up to {booking.maximum_guests} guests · {booking.booking_enabled?"Reservations enabled":"Reservations paused"} · Email confirmations {booking.email_confirmation?"on":"off"}</p></div><div><h3 className="font-semibold">Tables</h3><p>{tables.length} tables · {tableCapacity} seats</p></div><div><h3 className="font-semibold">Subscription</h3><p>{planName} · {plan?.billing_interval || "Monthly"} · {plan?.status || "Active"} · {price}</p></div></div></>}
      <div className="mt-8 flex justify-between border-t border-border pt-5"><Button type="button" variant="secondary" disabled={step===0||saving} onClick={()=>setStep((current)=>current-1)}>Back</Button>{step===STEPS.length-1?<Button type="button" onClick={finish} disabled={saving} isLoading={saving}>Finish setup</Button>:<Button type="button" onClick={next} disabled={saving} isLoading={saving}>Save and continue</Button>}</div>
    </section>
  </main>;
};

export default Onboarding;
