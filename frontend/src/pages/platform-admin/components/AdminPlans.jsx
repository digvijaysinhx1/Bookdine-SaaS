import { useCallback, useEffect, useMemo, useState } from "react";
import Alert from "../../../components/Alert.jsx";
import Button from "../../../components/Button.jsx";
import Card from "../../../components/Card.jsx";
import EmptyState from "../../../components/EmptyState.jsx";
import ErrorState from "../../../components/ErrorState.jsx";
import Input from "../../../components/Input.jsx";
import Loader from "../../../components/Loader.jsx";
import PageContainer from "../../../components/PageContainer.jsx";
import PageHeader from "../../../components/PageHeader.jsx";
import Select from "../../../components/Select.jsx";
import StatusBadge from "../../../components/StatusBadge.jsx";
import { getPlatformPlans, savePlanEntitlement, savePlanIdentity, savePlanPricing } from "../../../services/platformSubscriptionService.js";

const fromMinor = (value) => value == null ? "" : String(value / 100);
const toMinor = (value) => value.trim() === "" ? null : Math.round(Number(value) * 100);

export default function AdminPlans({ token }) {
  const [plans, setPlans] = useState([]);
  const [selectedId, setSelectedId] = useState("");
  const [identity, setIdentity] = useState(null);
  const [prices, setPrices] = useState({});
  const [entitlements, setEntitlements] = useState({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const response = await getPlatformPlans(token);
      const rows = response.data || [];
      setPlans(rows);
      setSelectedId((current) => rows.some((plan) => String(plan.id) === String(current)) ? current : String(rows[0]?.id || ""));
    } catch (exception) { setError(exception.message || "Unable to load plan configuration."); }
    finally { setLoading(false); }
  }, [token]);
  useEffect(() => { load(); }, [load]);

  const selected = useMemo(() => plans.find((plan) => String(plan.id) === String(selectedId)), [plans, selectedId]);
  useEffect(() => {
    if (!selected) return;
    setIdentity({ name: selected.name, slug: selected.slug, description: selected.description || "", display_order: selected.display_order ?? 0, is_active: Boolean(selected.is_active) });
    setEntitlements(Object.fromEntries(Object.entries(selected.entitlements || {}).map(([key, item]) => [key, item.value])));
    setPrices(Object.fromEntries((selected.pricing || []).map((item) => [`${item.billing_interval}`, { amount: fromMinor(item.amount_minor), currency: item.currency || "INR", isCustom: Boolean(item.is_custom), isActive: Boolean(item.is_active), providerPriceReference: item.provider_price_reference || "" }])));
  }, [selected]);

  const mutate = async (action, success) => {
    setSaving(true); setError(""); setNotice("");
    try { await action(); setNotice(success); await load(); }
    catch (exception) { setError(exception.message || "The configuration could not be saved."); }
    finally { setSaving(false); }
  };
  const updatePrice = (interval, key, value) => setPrices((current) => ({ ...current, [interval]: { ...(current[interval] || { amount: "", currency: "INR", isCustom: interval === "custom", isActive: true }), [key]: value } }));
  const savePrice = (interval) => {
    const price = prices[interval] || {};
    const amountMinor = price.isCustom ? null : toMinor(String(price.amount ?? ""));
    if (!price.isCustom && (!Number.isSafeInteger(amountMinor) || amountMinor < 0)) { setError("Enter a valid non-negative plan price."); return; }
    if (!/^[A-Z]{3}$/.test(price.currency || "")) { setError("Currency must be a three-letter code."); return; }
    mutate(() => savePlanPricing(token, selected.id, { billing_interval: interval, amount_minor: amountMinor, currency: price.currency, is_custom: Boolean(price.isCustom), is_active: Boolean(price.isActive), provider_price_reference: price.providerPriceReference || null }), `${selected.name} ${interval} pricing saved.`);
  };
  const saveEntitlementValue = (key, type) => {
    const value = entitlements[key];
    if (type === "integer" && (!Number.isSafeInteger(Number(value)) || Number(value) < 0)) { setError("Entitlement limits must be non-negative whole numbers."); return; }
    if (type === "string" && (typeof value !== "string" || value.length > 120)) { setError("String entitlements must be 120 characters or fewer."); return; }
    const normalized = type === "integer" ? Number(value) : value;
    mutate(() => savePlanEntitlement(token, selected.id, key, normalized), `${key.replaceAll("_", " ")} plan default saved.`);
  };

  if (loading && !plans.length) return <div className="flex min-h-64 items-center justify-center"><Loader label="Loading plan settings…" /></div>;
  if (error && !plans.length) return <ErrorState title="Plan settings unavailable" description={error} onRetry={load} />;

  return <PageContainer className="space-y-5">
    <PageHeader title="Plan management" description="Edit plan defaults and pricing. Tenant-specific overrides remain unchanged." />
    {error ? <Alert variant="error" title="Could not save changes">{error}</Alert> : null}
    {notice ? <Alert variant="success">{notice}</Alert> : null}
    {!plans.length ? <EmptyState title="No plans configured" description="Plans have not been configured for this environment." /> : <>
      <div className="grid gap-3 sm:grid-cols-3">{plans.map((plan) => <button type="button" key={plan.id} onClick={() => setSelectedId(String(plan.id))} className={`rounded-card border p-4 text-left transition-colors ${String(plan.id) === String(selectedId) ? "border-brand-600 bg-brand-50" : "border-border bg-surface hover:bg-surface-muted"}`} aria-pressed={String(plan.id) === String(selectedId)}><span className="flex items-center justify-between gap-2"><strong>{plan.name}</strong><StatusBadge status={plan.is_active ? "active" : "inactive"} /></span><span className="mt-1 block text-xs text-text-secondary">{plan.slug}</span></button>)}</div>
      {selected && identity ? <>
        <Card title="Plan identity" description="Changing a plan default affects tenants using that default. It does not overwrite tenant overrides.">
          <div className="grid gap-3 sm:grid-cols-2"><Input label="Name" value={identity.name} onChange={(event) => setIdentity((value) => ({ ...value, name: event.target.value }))} /><Input label="Slug" value={identity.slug} onChange={(event) => setIdentity((value) => ({ ...value, slug: event.target.value }))} /><Input label="Description" value={identity.description} onChange={(event) => setIdentity((value) => ({ ...value, description: event.target.value }))} /><Input label="Display order" type="number" min="0" step="1" value={identity.display_order} onChange={(event) => setIdentity((value) => ({ ...value, display_order: Number(event.target.value) }))} /><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={identity.is_active} onChange={(event) => setIdentity((value) => ({ ...value, is_active: event.target.checked }))} />Plan is active</label></div>
          <div className="mt-4 flex justify-end"><Button onClick={() => mutate(() => savePlanIdentity(token, selected.id, identity), "Plan identity updated.")} isLoading={saving}>Save identity</Button></div>
        </Card>

        <Card title="Pricing" description={selected.slug === "enterprise" ? "Enterprise uses custom pricing; do not enter a fixed public amount." : "Set monthly and yearly prices in the configured currency."}>
          <div className="grid gap-4 lg:grid-cols-2">{(selected.slug === "enterprise" ? ["custom"] : ["monthly", "yearly"]).map((interval) => {
            const price = prices[interval] || { amount: "", currency: "INR", isCustom: interval === "custom", isActive: true };
            return <form key={interval} onSubmit={(event) => { event.preventDefault(); savePrice(interval); }} className="rounded-control border border-border p-4"><h3 className="font-medium capitalize">{interval}</h3><div className="mt-3 grid gap-3 sm:grid-cols-2"><Input label={price.isCustom ? "Custom pricing" : "Amount"} type={price.isCustom ? "text" : "number"} min="0" step="0.01" value={price.isCustom ? "Talk to Sales" : price.amount} disabled={price.isCustom} onChange={(event) => updatePrice(interval, "amount", event.target.value)} /><Input label="Currency" maxLength={3} value={price.currency} onChange={(event) => updatePrice(interval, "currency", event.target.value.toUpperCase())} /><Input label="Razorpay plan/price reference (optional)" maxLength={100} value={price.providerPriceReference} onChange={(event) => updatePrice(interval, "providerPriceReference", event.target.value)} /><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={price.isActive} onChange={(event) => updatePrice(interval, "isActive", event.target.checked)} />Price is active</label></div><div className="mt-3 flex justify-end"><Button type="submit" size="sm" isLoading={saving}>Save {interval} pricing</Button></div></form>;
          })}</div>
        </Card>

        <Card title="Default entitlements" description="Edit the normalized plan_entitlements values. Existing tenant overrides take precedence and remain intact.">
          <div className="space-y-3">{Object.entries(selected.entitlements || {}).map(([key, item]) => <PlanEntitlement key={key} entitlementKey={key} item={item} value={entitlements[key]} enterprise={selected.slug === "enterprise"} saving={saving} onChange={(value) => setEntitlements((current) => ({ ...current, [key]: value }))} onSave={() => saveEntitlementValue(key, item.value_type)} />)}</div>
        </Card>
      </> : null}
    </>}
  </PageContainer>;
}

function PlanEntitlement({ entitlementKey, item, value, enterprise, saving, onChange, onSave }) {
  const label = entitlementKey.replaceAll("_", " ");
  const control = item.value_type === "boolean"
    ? <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={Boolean(value)} onChange={(event) => onChange(event.target.checked)} />Enabled</label>
    : item.value_type === "integer"
      ? <Input aria-label={`${label} plan default`} type="number" min="0" step="1" value={value ?? 0} onChange={(event) => onChange(event.target.value)} />
      : entitlementKey === "support_level"
        ? <Select aria-label="Support level" value={value ?? "standard"} onChange={(event) => onChange(event.target.value)}><option value="standard">Standard</option><option value="priority">Priority</option><option value="dedicated">Dedicated</option></Select>
        : <Input aria-label={`${label} plan default`} maxLength={120} value={value ?? ""} onChange={(event) => onChange(event.target.value)} />;
  const shown = enterprise && item.value_type === "integer" && entitlementKey.startsWith("max_") && Number(item.value) === 0 ? "Custom capacity not configured" : String(item.value);
  return <div className="grid gap-3 rounded-control border border-border p-4 sm:grid-cols-[minmax(10rem,1fr)_minmax(12rem,1fr)_auto] sm:items-center"><div><p className="font-medium capitalize">{label}</p><p className="mt-1 text-xs text-text-secondary">Current plan default: {shown}</p></div><div>{control}</div><Button size="sm" onClick={onSave} disabled={saving}>Save default</Button></div>;
}
