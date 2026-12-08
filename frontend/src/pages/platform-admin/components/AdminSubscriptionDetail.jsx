import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import Alert from "../../../components/Alert.jsx";
import Button from "../../../components/Button.jsx";
import Card from "../../../components/Card.jsx";
import ConfirmationDialog from "../../../components/ConfirmationDialog.jsx";
import ErrorState from "../../../components/ErrorState.jsx";
import Input from "../../../components/Input.jsx";
import Loader from "../../../components/Loader.jsx";
import PageContainer from "../../../components/PageContainer.jsx";
import PageHeader from "../../../components/PageHeader.jsx";
import Select from "../../../components/Select.jsx";
import StatusBadge from "../../../components/StatusBadge.jsx";
import { assignPlatformPlan, getPlatformPlans, getPlatformSubscription, getPlatformPaymentHistory, removeTenantEntitlement, resetTenantEntitlement, saveTenantEntitlement, updateEnterprisePricing, updatePlatformStatus } from "../../../services/platformSubscriptionService.js";
import { getPlatformBillingActivity } from "../../../services/platformAdminService.js";

const STATUSES = ["trialing", "active", "past_due", "cancelled", "expired", "suspended"];
const CAPACITY_KEYS = new Set(["max_locations", "max_tables", "max_staff", "max_monthly_reservations"]);
const date = (value) => value ? new Intl.DateTimeFormat("en-IN", { dateStyle: "medium" }).format(new Date(value)) : "Not set";
const number = (value) => new Intl.NumberFormat("en-IN").format(value || 0);

export default function AdminSubscriptionDetail({ token }) {
  const { slug } = useParams();
  const [data, setData] = useState(null);
  const [plans, setPlans] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [planSlug, setPlanSlug] = useState("");
  const [interval, setInterval] = useState("monthly");
  const [periodStart, setPeriodStart] = useState("");
  const [periodEnd, setPeriodEnd] = useState("");
  const [nextStatus, setNextStatus] = useState("");
  const [priceMajor, setPriceMajor] = useState("");
  const [currency, setCurrency] = useState("INR");
  const [values, setValues] = useState({});
  const [confirmation, setConfirmation] = useState(null);
  const [payments, setPayments] = useState({ items: [], pagination: { page: 1, total_pages: 0 } });
  const [paymentStatusFilter, setPaymentStatusFilter] = useState("");
  const [subscriptionHistory, setSubscriptionHistory] = useState({ items: [] });

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const [subscriptionResponse, plansResponse, paymentsResponse, historyResponse] = await Promise.all([getPlatformSubscription(token, slug), getPlatformPlans(token), getPlatformPaymentHistory(token, slug), getPlatformBillingActivity(token, { tenant: slug, page: "1", page_size: "10" })]);
      const next = subscriptionResponse.data;
      setData(next); setPlans(plansResponse.data || []);
      setPlanSlug(next.subscription.plan?.slug || "starter");
      setInterval(next.subscription.billing_interval || "monthly");
      setPeriodStart(next.subscription.current_period_start?.slice(0, 10) || "");
      setPeriodEnd(next.subscription.current_period_end?.slice(0, 10) || "");
      setNextStatus(next.subscription.status);
      setPriceMajor(next.subscription.agreed_price_amount_minor == null ? "" : String(next.subscription.agreed_price_amount_minor / 100));
      setCurrency(next.subscription.agreed_price_currency || "INR");
      setValues(Object.fromEntries(Object.entries(next.effective_entitlements || {}).map(([key, item]) => [key, item.value])));
      setPayments(paymentsResponse.data);
      setSubscriptionHistory(historyResponse.data);
    } catch (exception) { setError(exception.message || "Unable to load this restaurant’s subscription."); }
    finally { setLoading(false); }
  }, [token, slug]);
  const loadPayments = async (page, status = paymentStatusFilter) => { try { setPayments((await getPlatformPaymentHistory(token, slug, page, status ? { status } : {})).data); } catch (exception) { setError(exception.message || "Unable to load payment history."); } };
  const loadSubscriptionHistory = async (page) => { try { setSubscriptionHistory((await getPlatformBillingActivity(token, { tenant: slug, page: String(page), page_size: "10" })).data); } catch (exception) { setError(exception.message || "Unable to load subscription history."); } };
  useEffect(() => { load(); }, [load]);

  const subscription = data?.subscription;
  const enterprise = subscription?.plan?.slug === "enterprise";
  const selectedPlan = useMemo(() => plans.find((plan) => plan.slug === subscription?.plan?.slug), [plans, subscription]);
  const doMutation = async (action, success) => {
    setSaving(true); setError(""); setNotice("");
    try { await action(); setNotice(success); setConfirmation(null); await load(); }
    catch (exception) { setError(exception.message || "The change could not be saved."); }
    finally { setSaving(false); }
  };

  const savePlan = () => setConfirmation({ title: "Change subscription plan?", description: `This assigns ${planSlug} to ${data.restaurant.name}. Existing restaurant data will be retained.`, confirmLabel: "Change plan", run: () => doMutation(() => assignPlatformPlan(token, slug, { plan_slug: planSlug, status: subscription.status === "cancelled" || subscription.status === "expired" ? "active" : subscription.status, billing_interval: planSlug === "enterprise" ? "custom" : interval, current_period_start: periodStart || null, current_period_end: periodEnd || null }), "Plan updated. Existing restaurant records were retained.") });
  const saveStatus = () => setConfirmation({ title: "Update subscription status?", description: `Set ${data.restaurant.name} to ${nextStatus.replaceAll("_", " ")}?`, confirmLabel: "Update status", variant: "primary", run: () => doMutation(() => updatePlatformStatus(token, slug, { subscription_id: subscription.id, status: nextStatus }), "Subscription status updated.") });
  const savePrice = (event) => { event.preventDefault(); const amountMinor = priceMajor.trim() === "" ? null : Math.round(Number(priceMajor) * 100); if (amountMinor != null && (!Number.isSafeInteger(amountMinor) || amountMinor < 0)) { setError("Enter a valid non-negative price."); return; } doMutation(() => updateEnterprisePricing(token, slug, { subscription_id: subscription.id, amount_minor: amountMinor, currency }), "Enterprise pricing updated."); };

  const updateEntitlement = (key, value) => setValues((current) => ({ ...current, [key]: value }));
  const saveEntitlement = (key, type) => {
    const raw = values[key];
    const value = type === "integer" ? Number(raw) : raw;
    if (type === "integer" && (!Number.isSafeInteger(value) || value < 0)) { setError("Entitlement limits must be non-negative whole numbers."); return; }
    if (type === "string" && (typeof value !== "string" || value.length > 120)) { setError("Support level must be 120 characters or fewer."); return; }
    doMutation(() => saveTenantEntitlement(token, slug, key, value), `${key.replaceAll("_", " ")} override saved.`);
  };
  const confirmOverrideRemoval = (key, reset) => setConfirmation({ title: reset ? "Reset to plan default?" : "Remove tenant override?", description: `The effective value for ${key.replaceAll("_", " ")} will come from the plan after this change.`, confirmLabel: reset ? "Reset override" : "Remove override", variant: "danger", run: () => doMutation(() => reset ? resetTenantEntitlement(token, slug, key) : removeTenantEntitlement(token, slug, key), "Tenant override removed; the plan default now applies.") });

  if (loading && !data) return <div className="flex min-h-64 items-center justify-center"><Loader label="Loading subscription details…" /></div>;
  if (error && !data) return <ErrorState title="Subscription details unavailable" description={error} onRetry={load} />;
  if (!data) return null;

  return <PageContainer className="space-y-5">
    <PageHeader title={data.restaurant.name} description={`Subscription and effective entitlements for ${data.restaurant.slug}.`} action={<Link to="/platform-admin/subscriptions" className="text-sm font-medium text-brand-800 hover:underline">Back to subscriptions</Link>} />
    {error ? <Alert variant="error" title="Could not save changes">{error}</Alert> : null}
    {notice ? <Alert variant="success">{notice}</Alert> : null}
    {enterprise ? <Alert variant="info" title="Custom Plan">Managed by Bookdine. Enterprise capacities are configured individually and are not unlimited.</Alert> : null}

    <Card title="Current subscription" description="Current state and period data from the subscription record.">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Info label="Plan" value={subscription.plan?.name || "Unassigned"} />
        <Info label="Status" value={<StatusBadge status={subscription.status} />} />
        <Info label="Billing interval" value={subscription.billing_interval} />
        <Info label="Start date" value={date(subscription.start_at)} />
        <Info label="Period start" value={date(subscription.current_period_start)} />
        <Info label="Period end" value={date(subscription.current_period_end)} />
        <Info label="Cancellation" value={subscription.cancel_at_period_end ? `At period end${subscription.cancelled_at ? ` · ${date(subscription.cancelled_at)}` : ""}` : subscription.cancelled_at ? `Cancelled ${date(subscription.cancelled_at)}` : "Not scheduled"} />
        <Info label="Agreed price" value={subscription.pricing?.is_custom ? "Custom pricing" : subscription.agreed_price_amount_minor != null ? `${currency} ${number(subscription.agreed_price_amount_minor / 100)}` : subscription.pricing?.amount_minor != null ? `${subscription.pricing.currency} ${number(subscription.pricing.amount_minor / 100)}` : "Not configured"} />
      </div>
    </Card>

    <Card title="Restaurant onboarding" description="Setup completion state recorded for this tenant.">
      <Info label="Status" value={data.restaurant.onboarding_completed ? "Completed" : "In progress"} />
      <Info label="Completed at" value={date(data.restaurant.onboarding_completed_at)} />
    </Card>

    <Card title="Payment history" description="Payment state and provider references for support and reconciliation.">
      <div className="mb-4 max-w-xs"><Select label="Payment status" value={paymentStatusFilter} onChange={(event) => { const status = event.target.value; setPaymentStatusFilter(status); void loadPayments(1, status); }}><option value="">All statuses</option><option value="captured">Captured</option><option value="failed">Failed</option><option value="pending">Pending</option><option value="created">Created</option><option value="authorized">Authorized</option><option value="refunded">Refunded</option></Select></div>
      {payments.items?.length ? <div className="space-y-3">{payments.items.map((payment, index) => <div key={`${payment.provider_order_id || "payment"}-${index}`} className="grid gap-2 rounded-control border border-border p-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
        <Info label="Status" value={<StatusBadge status={payment.status} />} />
        <Info label="Amount" value={`${payment.currency} ${number(payment.amount_minor / 100)}`} />
        <Info label="Provider" value={payment.provider} />
        <Info label="Payment date" value={date(payment.paid_at || payment.created_at)} />
        <Info label="Plan" value={payment.plans?.name || subscription.plan?.name} />
        <Info label="Billing interval" value={payment.billing_interval} />
        <Info label="Order reference" value={payment.provider_order_id} />
        <Info label="Payment reference" value={payment.provider_payment_id} />
      </div>)}</div> : <p className="text-sm text-text-secondary">No payment records yet.</p>}
      {payments.pagination.total_pages > 1 ? <div className="mt-4 flex items-center justify-between text-sm"><span>Page {payments.pagination.page} of {payments.pagination.total_pages}</span><div className="flex gap-2"><Button size="sm" variant="secondary" disabled={payments.pagination.page <= 1} onClick={() => loadPayments(payments.pagination.page - 1)}>Previous</Button><Button size="sm" variant="secondary" disabled={payments.pagination.page >= payments.pagination.total_pages} onClick={() => loadPayments(payments.pagination.page + 1)}>Next</Button></div></div> : null}
    </Card>

    <Card title="Subscription history" description="Recorded subscription changes from the existing audit log.">
      {subscriptionHistory.items?.length ? <ul className="divide-y divide-border">{subscriptionHistory.items.map((event, index) => <li key={`${event.timestamp}-${index}`} className="grid gap-2 py-3 sm:grid-cols-[minmax(10rem,0.8fr)_minmax(0,1fr)]"><span className="text-xs text-text-secondary">{date(event.timestamp)}</span><span className="text-sm"><strong className="capitalize">{String(event.action).replaceAll(".", " ")}</strong>{event.previous?.status || event.current?.status ? <span className="ml-2 text-text-secondary">{event.previous?.status ? `${event.previous.status.replaceAll("_", " ")} → ` : ""}{event.current?.status || "started"}</span> : null}{event.current?.billing_interval ? <span className="ml-2 text-text-secondary">· {event.current.billing_interval}</span> : null}</span></li>)}</ul> : <p className="text-sm text-text-secondary">No subscription events recorded.</p>}
      {subscriptionHistory.pagination?.total_pages > 1 ? <div className="mt-3 flex items-center justify-between text-sm"><span>Page {subscriptionHistory.pagination.page} of {subscriptionHistory.pagination.total_pages}</span><div className="flex gap-2"><Button size="sm" variant="secondary" disabled={subscriptionHistory.pagination.page <= 1} onClick={() => loadSubscriptionHistory(subscriptionHistory.pagination.page - 1)}>Previous</Button><Button size="sm" variant="secondary" disabled={subscriptionHistory.pagination.page >= subscriptionHistory.pagination.total_pages} onClick={() => loadSubscriptionHistory(subscriptionHistory.pagination.page + 1)}>Next</Button></div></div> : null}
    </Card>

    <Card title="Usage" description="Calculated by the centralized subscription usage service. Existing data is retained after plan changes.">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Usage label="Locations" current={data.usage.current.current_locations} limit={data.usage.limits.max_locations} custom={enterprise} />
        <Usage label="Tables" current={data.usage.current.current_tables} limit={data.usage.limits.max_tables} custom={enterprise} />
        <Usage label="Active staff" current={data.usage.current.current_staff} limit={data.usage.limits.max_staff} custom={enterprise} />
        <Usage label="Monthly reservations" current={data.usage.current.monthly_reservations} limit={data.usage.limits.max_monthly_reservations} custom={enterprise} />
      </div>
      {data.usage.over_limit?.map((item) => <Alert key={item.usage} variant="warning" className="mt-3">Over limit: {number(item.current)} / {number(item.limit)} {item.usage.replaceAll("_", " ")}.</Alert>)}
      {data.usage.custom_capacity_not_configured?.length ? <p className="mt-3 text-sm text-amber-800">Custom capacity not configured: {data.usage.custom_capacity_not_configured.map((key) => key.replace(/^max_/, "").replaceAll("_", " ")).join(", ")}.</p> : null}
    </Card>

    <Card title="Change plan" description="A plan change creates a new subscription record and keeps existing restaurant data.">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Select label="Plan" value={planSlug} onChange={(event) => { setPlanSlug(event.target.value); setInterval(event.target.value === "enterprise" ? "custom" : interval === "custom" ? "monthly" : interval); }}><option value="starter">Starter</option><option value="growth">Growth</option><option value="enterprise">Enterprise</option></Select>
        <Select label="Billing interval" value={planSlug === "enterprise" ? "custom" : interval} disabled={planSlug === "enterprise"} onChange={(event) => setInterval(event.target.value)}><option value="monthly">Monthly</option><option value="yearly">Yearly</option><option value="custom">Custom</option></Select>
        <Input label="Period starts" type="date" value={periodStart} onChange={(event) => setPeriodStart(event.target.value)} />
        <Input label="Period ends" type="date" value={periodEnd} onChange={(event) => setPeriodEnd(event.target.value)} />
      </div>
      <div className="mt-4 flex justify-end"><Button onClick={savePlan} disabled={saving || (planSlug === subscription.plan?.slug && (planSlug === "enterprise" || interval === subscription.billing_interval))}>Save plan</Button></div>
    </Card>

    <Card title="Subscription status" description="Manual status changes are audited and do not trigger payment automation.">
      <div className="grid gap-3 sm:grid-cols-[minmax(12rem,1fr)_auto] sm:items-end"><Select label="Status" value={nextStatus} onChange={(event) => setNextStatus(event.target.value)}>{STATUSES.map((status) => <option key={status} value={status}>{status.replaceAll("_", " ")}</option>)}</Select><Button onClick={saveStatus} disabled={saving || nextStatus === subscription.status}>Update status</Button></div>
    </Card>

    {enterprise ? <Card title="Negotiated Enterprise price" description="Enter a price in the selected currency. Leave blank to clear the negotiated amount.">
      <form onSubmit={savePrice} className="grid gap-3 sm:grid-cols-[1fr_10rem_auto] sm:items-end"><Input label="Amount" type="number" min="0" step="0.01" value={priceMajor} onChange={(event) => setPriceMajor(event.target.value)} placeholder="Custom amount" /><Input label="Currency" value={currency} maxLength={3} onChange={(event) => setCurrency(event.target.value.toUpperCase())} /><Button type="submit" isLoading={saving}>Save price</Button></form>
    </Card> : null}

    <Card title="Effective entitlements" description="Compare plan defaults with tenant overrides. Saving an override does not change the plan default.">
      <div className="space-y-3">{Object.entries(data.effective_entitlements || {}).map(([key, item]) => {
        const defaultItem = selectedPlan?.entitlements?.[key];
        const isOverride = item.source === "tenant_override";
        const isCustomCapacity = enterprise && CAPACITY_KEYS.has(key) && item.value === 0 && !isOverride;
        return <EntitlementRow key={key} entitlementKey={key} item={item} planDefault={defaultItem} value={values[key]} enterprise={enterprise} isOverride={isOverride} isCustomCapacity={isCustomCapacity} saving={saving} onChange={(value) => updateEntitlement(key, value)} onSave={() => saveEntitlement(key, item.value_type)} onRemove={() => confirmOverrideRemoval(key, false)} onReset={() => confirmOverrideRemoval(key, true)} />;
      })}</div>
    </Card>
    <ConfirmationDialog open={Boolean(confirmation)} title={confirmation?.title} description={confirmation?.description} confirmLabel={confirmation?.confirmLabel} variant={confirmation?.variant || "danger"} loading={saving} onClose={() => setConfirmation(null)} onConfirm={() => confirmation?.run?.()} />
  </PageContainer>;
}

function Info({ label, value }) { return <div><p className="text-xs font-medium uppercase tracking-wide text-text-secondary">{label}</p><div className="mt-1 text-sm font-semibold capitalize text-text-primary">{value || "—"}</div></div>; }
function Usage({ label, current, limit, custom }) { return <div className="rounded-control bg-surface-muted p-4"><p className="text-sm text-text-secondary">{label}</p><p className="mt-1 text-lg font-semibold">{custom ? number(current) : `${number(current)} / ${number(limit)}`}</p>{custom ? <p className="text-xs text-text-secondary">Custom capacity</p> : limit && current > limit ? <p className="text-xs font-medium text-amber-800">Over limit</p> : null}</div>; }

function EntitlementRow({ entitlementKey, item, planDefault, value, enterprise, isOverride, isCustomCapacity, saving, onChange, onSave, onRemove, onReset }) {
  const label = entitlementKey.replaceAll("_", " ");
  const input = item.value_type === "boolean"
    ? <label className="flex min-h-10 items-center gap-2 text-sm"><input type="checkbox" checked={Boolean(value)} onChange={(event) => onChange(event.target.checked)} />Enabled</label>
    : item.value_type === "integer"
      ? <Input aria-label={`${label} override`} type="number" min="0" step="1" value={value ?? ""} onChange={(event) => onChange(event.target.value)} />
      : entitlementKey === "support_level"
        ? <Select aria-label={`${label} override`} value={value ?? "standard"} onChange={(event) => onChange(event.target.value)}><option value="standard">Standard</option><option value="priority">Priority</option><option value="dedicated">Dedicated</option></Select>
        : <Input aria-label={`${label} override`} maxLength={120} value={value ?? ""} onChange={(event) => onChange(event.target.value)} />;
  return <div className="grid gap-3 rounded-control border border-border p-4 lg:grid-cols-[minmax(10rem,1fr)_minmax(10rem,1fr)_minmax(14rem,1.2fr)_auto] lg:items-center">
    <div><p className="font-medium capitalize">{label}</p><p className="mt-1 text-xs text-text-secondary">{item.value_type} · {isOverride ? "Tenant Override" : "Plan Default"}</p></div>
    <div className="text-xs"><p className="text-text-secondary">Plan default</p><p className="mt-1 font-medium">{planDefault ? String(planDefault.value) : "Not set"}</p></div>
    <div><div className="mb-1 flex flex-wrap items-center gap-2 text-xs text-text-secondary"><span>Effective value:</span><strong className="text-text-primary">{isCustomCapacity ? "Not configured" : String(item.value)}</strong><span>({item.source === "tenant_override" ? "Tenant override" : item.source === "plan" ? "Plan default" : "Safe default"})</span></div>{enterprise ? input : null}</div>
    {enterprise ? <div className="flex flex-wrap gap-2"><Button size="sm" onClick={onSave} disabled={saving}>Save</Button>{isOverride ? <><Button size="sm" variant="secondary" onClick={onReset} disabled={saving}>Reset to plan</Button><Button size="sm" variant="ghost" onClick={onRemove} disabled={saving}>Remove</Button></> : null}</div> : null}
  </div>;
}
