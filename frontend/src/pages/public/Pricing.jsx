import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { getPublicPlans } from "../../services/subscriptionService.js";
import Loader from "../../components/Loader.jsx";

const formatPrice = (price) => {
  if (price.is_custom) return "Custom pricing";
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: price.currency, maximumFractionDigits: 0 }).format(price.amount_minor / 100);
};
export default function Pricing() {
  const [plans, setPlans] = useState([]); const [error, setError] = useState("");
  useEffect(() => { getPublicPlans().then((response) => setPlans(response.data || [])).catch((err) => setError(err.message || "Pricing is temporarily unavailable.")); }, []);
  return <main className="min-h-screen bg-background px-4 py-12 sm:px-8"><div className="mx-auto max-w-6xl">
    <header className="mb-10 text-center"><Link to="/login" className="text-sm font-semibold text-brand-700">Bookdine</Link><h1 className="mt-4 text-3xl font-bold text-text-primary sm:text-4xl">Plans for every restaurant</h1><p className="mt-3 text-text-secondary">Choose the capacity and support that fit your team.</p></header>
    {!plans.length && !error ? <div className="flex justify-center"><Loader label="Loading plans…" /></div> : null}{error ? <p role="alert" className="text-center text-red-700">{error}</p> : null}
    <div className="grid gap-5 md:grid-cols-3">{plans.map((plan) => { const prices = plan.pricing.filter((price) => price.is_active); const recommended = plan.slug === "growth"; const enterprise = plan.slug === "enterprise"; return <article key={plan.slug} className={`rounded-card border bg-surface p-6 shadow-card ${recommended ? "border-brand-500 ring-2 ring-brand-100" : "border-border"}`}>
      {recommended ? <p className="mb-3 text-xs font-bold uppercase tracking-wider text-brand-700">Recommended</p> : null}<h2 className="text-xl font-semibold text-text-primary">{plan.name}</h2><p className="mt-2 min-h-12 text-sm text-text-secondary">{plan.description}</p>
      {enterprise ? <><p className="mt-5 text-2xl font-bold text-text-primary">Custom pricing</p><p className="mt-2 text-sm text-text-secondary">Custom capacity and configuration, managed by Bookdine.</p><button type="button" disabled title="Sales contact workflow will be added later" className="mt-6 inline-flex min-h-11 cursor-not-allowed items-center rounded-control bg-brand-700 px-4 font-semibold text-white opacity-70">Talk to Sales</button></> : <><div className="mt-5 space-y-2">{prices.map((price) => <p key={price.billing_interval} className="text-lg font-semibold text-text-primary">{formatPrice(price)}<span className="ml-1 text-sm font-normal text-text-secondary">/ {price.billing_interval === "yearly" ? "year" : "month"}</span></p>)}</div><Link to="/login" className="mt-6 inline-flex min-h-11 items-center rounded-control border border-border px-4 font-semibold text-text-primary">Get started</Link></>}
      <ul className="mt-6 space-y-2 border-t border-border pt-5 text-sm text-text-secondary">{Object.entries(plan.entitlements || {}).filter(([, item]) => item.value_type === "integer" && item.value > 0).map(([key, item]) => <li key={key}>{new Intl.NumberFormat("en-IN").format(item.value)} {key.replace("max_", "").replaceAll("_", " ")}</li>)}</ul>
    </article>; })}</div><p className="mt-8 text-center text-xs text-text-secondary">Plan limits and capabilities are managed by Bookdine. Enterprise is configured per restaurant and has defined capacity.</p>
  </div></main>;
}
