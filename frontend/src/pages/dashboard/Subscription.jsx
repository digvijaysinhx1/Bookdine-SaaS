import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { useAuth } from "../../hooks/useAuth.js";
import Alert from "../../components/Alert.jsx";
import Button from "../../components/Button.jsx";
import Card from "../../components/Card.jsx";
import Loader from "../../components/Loader.jsx";
import PageContainer from "../../components/PageContainer.jsx";
import PageHeader from "../../components/PageHeader.jsx";
import { createSubscriptionCheckout, getEntitlements, getPublicPlans, getSubscription, getSubscriptionUsage, verifySubscriptionPayment } from "../../services/subscriptionService.js";
import { acquireSubscriptionCheckoutLock, initialSubscriptionCheckoutState, isSubscriptionCheckoutBusy, subscriptionCheckoutReducer } from "../../utils/subscriptionCheckout.js";

const loadRazorpay = () => new Promise((resolve, reject) => {
  if (window.Razorpay) return resolve();
  let script = document.querySelector('script[data-razorpay-checkout="true"]');
  if (script) {
    script.addEventListener("load", resolve, { once: true });
    script.addEventListener("error", reject, { once: true });
    return;
  }
  script = document.createElement("script");
  script.src = "https://checkout.razorpay.com/v1/checkout.js";
  script.dataset.razorpayCheckout = "true";
  script.onload = resolve;
  script.onerror = reject;
  document.body.appendChild(script);
});

const checkoutRequestId = () => globalThis.crypto?.randomUUID?.() || `xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx`.replace(/[xy]/g, (character) => {
  const value = Math.floor(Math.random() * 16);
  return (character === "x" ? value : (value & 3) | 8).toString(16);
});
const checkoutKey = (slug, interval) => `bookdine:subscription-checkout:${slug}:${interval}`;
const pendingPaymentKey = "bookdine:pending-subscription-payment";
const getCheckoutRequestId = (slug, interval) => {
  const key = checkoutKey(slug, interval);
  const previous = sessionStorage.getItem(key);
  if (previous) return previous;
  const requestId = checkoutRequestId();
  sessionStorage.setItem(key, requestId);
  return requestId;
};

const number = (value) => new Intl.NumberFormat("en-IN").format(value || 0);
const date = (value) => value ? new Intl.DateTimeFormat("en-IN", { dateStyle: "medium" }).format(new Date(value)) : "Not set";
const Subscription = () => {
  const { accessToken, user } = useAuth();
  const canManageBilling = user?.role === "RESTAURANT_ADMIN";
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [plans, setPlans] = useState([]);
  const [checkout, dispatchCheckout] = useReducer(subscriptionCheckoutReducer, initialSubscriptionCheckoutState);
  const checkoutState = checkout.status;
  const paymentMessage = checkout.message;
  const [paymentResult, setPaymentResult] = useState(null);
  const checkoutLock = useRef(false);
  const verificationLock = useRef(false);
  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const [subscription, entitlements, usage, planResult] = await Promise.all([getSubscription(accessToken), getEntitlements(accessToken), getSubscriptionUsage(accessToken), getPublicPlans()]);
      setResult({ subscription: subscription.data.subscription, entitlements: entitlements.data.effective_entitlements, usage: usage.data });
      setPlans(planResult.data || []);
    } catch (err) { setError(err.message || "Unable to load subscription information."); }
    finally { setLoading(false); }
  }, [accessToken]);
  const verifyPayment = useCallback(async (result) => {
    if (!result || verificationLock.current) return;
    verificationLock.current = true;
    dispatchCheckout({ type: "verification_started" });
    try {
      const response = await verifySubscriptionPayment(accessToken, {
        razorpay_order_id: result.razorpay_order_id,
        razorpay_payment_id: result.razorpay_payment_id,
        razorpay_signature: result.razorpay_signature,
      });
      if (response.data.status === "captured") {
        sessionStorage.removeItem(checkoutKey(result.plan_slug, result.billing_interval));
        sessionStorage.removeItem(pendingPaymentKey);
        dispatchCheckout({ type: "verification_result", status: "captured" }); setPaymentResult(null);
        await load();
      } else if (response.data.status === "failed") {
        sessionStorage.removeItem(checkoutKey(result.plan_slug, result.billing_interval));
        sessionStorage.removeItem(pendingPaymentKey);
        dispatchCheckout({ type: "verification_result", status: "failed" }); setPaymentResult(null);
      } else {
        dispatchCheckout({ type: "verification_result", status: response.data.status });
      }
    } catch (exception) {
      dispatchCheckout({ type: "verification_unavailable", message: exception.message });
    } finally { verificationLock.current = false; }
  }, [accessToken, load]);
  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(pendingPaymentKey);
      if (!saved) return;
      const pending = JSON.parse(saved);
      if (!pending?.razorpay_order_id || !pending?.razorpay_payment_id || !pending?.razorpay_signature) return;
      setPaymentResult(pending); dispatchCheckout({ type: "verification_unavailable" });
      void verifyPayment(pending);
    } catch { sessionStorage.removeItem(pendingPaymentKey); }
  }, [verifyPayment]);
  const startCheckout = async (plan, billingInterval) => {
    if (isSubscriptionCheckoutBusy(checkoutState) || !acquireSubscriptionCheckoutLock(checkoutLock)) return;
    dispatchCheckout({ type: "checkout_started" }); setError("");
    try {
      const response = await createSubscriptionCheckout(accessToken, {
        plan_slug: plan.slug,
        billing_interval: billingInterval,
        checkout_request_id: getCheckoutRequestId(plan.slug, billingInterval),
      });
      const checkout = response.data;
      await loadRazorpay();
      const widget = new window.Razorpay({
        key: checkout.key_id,
        order_id: checkout.order_id,
        amount: checkout.amount,
        currency: checkout.currency,
        name: "Bookdine",
        description: `${checkout.plan.name} · ${checkout.billing_interval}`,
        handler: (result) => { checkoutLock.current = false; const verificationResult = { ...result, plan_slug: plan.slug, billing_interval: billingInterval }; sessionStorage.setItem(pendingPaymentKey, JSON.stringify(verificationResult)); setPaymentResult(verificationResult); void verifyPayment(verificationResult); },
        modal: { ondismiss: () => { if (checkoutLock.current) { checkoutLock.current = false; dispatchCheckout({ type: "checkout_dismissed" }); } } },
        theme: { color: "#4f46e5" },
      });
      widget.on("payment.failed", () => { checkoutLock.current = false; dispatchCheckout({ type: "provider_payment_failed" }); });
      dispatchCheckout({ type: "checkout_opened" }); widget.open();
    } catch (exception) {
      checkoutLock.current = false; dispatchCheckout({ type: "checkout_failed", message: exception.message });
    }
  };
  useEffect(() => { load(); }, [load]);
  if (loading) return <div className="flex min-h-64 items-center justify-center"><Loader label="Loading subscription…" /></div>;
  return <PageContainer>
    <PageHeader title="Subscription" description="View your current plan, included capabilities, and usage." />
    {error ? <Alert variant="error">{error}</Alert> : null}
    {result ? <div className="space-y-5">
      <Card title={result.subscription.plan?.name || "Current plan"} description={result.subscription.plan?.description}>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Info label="Status" value={result.subscription.status} />
          <Info label="Billing interval" value={result.subscription.billing_interval} />
          <Info label="Plan price" value={result.subscription.pricing?.is_custom ? "Custom pricing" : result.subscription.pricing ? `${new Intl.NumberFormat("en-IN", { style: "currency", currency: result.subscription.pricing.currency, maximumFractionDigits: 0 }).format(result.subscription.pricing.amount_minor / 100)} / ${result.subscription.billing_interval}` : "Not configured"} />
          <Info label="Period starts" value={date(result.subscription.current_period_start)} />
          <Info label="Period ends" value={date(result.subscription.current_period_end)} />
        </div>
        {result.subscription.plan?.slug === "enterprise" ? <p className="mt-4 rounded-control bg-brand-50 px-4 py-3 text-sm text-brand-800">Custom capacity and configuration managed by Bookdine.</p> : null}
      </Card>
      <Card title="Usage" description="Usage is calculated from current restaurant records. Existing data is retained if it exceeds a plan limit.">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Usage label="Tables" current={result.usage.current.current_tables} limit={result.usage.limits.max_tables} custom={result.subscription.plan?.slug === "enterprise"} />
          <Usage label="Staff" current={result.usage.current.current_staff} limit={result.usage.limits.max_staff} custom={result.subscription.plan?.slug === "enterprise"} />
          <Usage label="Locations" current={result.usage.current.current_locations} limit={result.usage.limits.max_locations} custom={result.subscription.plan?.slug === "enterprise"} />
          <Usage label="Reservations this month" current={result.usage.current.monthly_reservations} limit={result.usage.limits.max_monthly_reservations} custom={result.subscription.plan?.slug === "enterprise"} />
        </div>
        {result.usage.downgrade_requires_resolution ? <p className="mt-4 text-sm text-amber-800">Current usage exceeds one or more limits. Contact Bookdine before changing plans.</p> : null}
      </Card>
      <Card title="Included capabilities"><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{Object.entries(result.entitlements).filter(([, item]) => item.value_type === "boolean").map(([key, item]) => <div key={key} className="flex items-center justify-between rounded-control border border-border px-3 py-2 text-sm"><span className="capitalize">{key.replaceAll("_", " ")}</span><span className={item.value ? "text-emerald-700" : "text-text-secondary"}>{item.value ? "Included" : "Not included"}</span></div>)}</div></Card>
      {canManageBilling && result.subscription.plan?.slug === "enterprise" ? <Alert variant="info" title="Managed Enterprise billing">Plan and pricing changes are managed by Bookdine. Contact your Bookdine representative to update this subscription.</Alert> : null}
      {checkoutState !== "idle" || paymentMessage ? <Alert variant={checkoutState === "failed" ? "error" : checkoutState === "succeeded" ? "success" : "info"}>{paymentMessage}{checkoutState === "pending" && paymentResult ? <Button className="ml-3" size="sm" disabled={isSubscriptionCheckoutBusy(checkoutState)} onClick={() => verifyPayment(paymentResult)}>Retry verification</Button> : null}</Alert> : null}
      {canManageBilling && result.subscription.plan?.slug !== "enterprise" ? <Card title="Change plan" description="Plan prices come from Bookdine pricing. Payment is confirmed by Bookdine before your subscription changes.">
        <div className="grid gap-4 md:grid-cols-2">{plans.filter((plan) => plan.slug !== "enterprise").map((plan) => <div key={plan.id} className="rounded-control border border-border p-4"><h3 className="font-semibold">{plan.name}</h3><p className="mt-1 text-sm text-text-secondary">{plan.description}</p><div className="mt-3 flex flex-wrap gap-2">{(plan.pricing || []).filter((price) => price.is_active && ["monthly", "yearly"].includes(price.billing_interval)).map((price) => <Button key={price.billing_interval} size="sm" variant={plan.slug === result.subscription.plan?.slug && price.billing_interval === result.subscription.billing_interval ? "secondary" : "primary"} disabled={isSubscriptionCheckoutBusy(checkoutState) || (plan.slug === result.subscription.plan?.slug && price.billing_interval === result.subscription.billing_interval)} isLoading={checkoutState === "creating"} onClick={() => startCheckout(plan, price.billing_interval)}>{plan.slug === result.subscription.plan?.slug && price.billing_interval === result.subscription.billing_interval ? "Current plan" : `Choose ${price.billing_interval} · ${new Intl.NumberFormat("en-IN", { style: "currency", currency: price.currency, maximumFractionDigits: 0 }).format(price.amount_minor / 100)}`}</Button>)}</div></div>)}</div>
        <p className="mt-4 rounded-control bg-brand-50 px-4 py-3 text-sm text-brand-800">Enterprise uses managed/custom billing. Contact Bookdine to discuss an Enterprise subscription.</p>
      </Card> : null}
    </div> : null}
  </PageContainer>;
};
const Info = ({ label, value }) => <div><p className="text-xs font-medium uppercase tracking-wide text-text-secondary">{label}</p><p className="mt-1 text-sm font-semibold capitalize text-text-primary">{value || "—"}</p></div>;
const Usage = ({ label, current, limit, custom }) => <div className="rounded-control bg-surface-muted p-4"><p className="text-sm text-text-secondary">{label}</p><p className="mt-1 text-lg font-semibold text-text-primary">{custom ? "Custom capacity" : <>{number(current)} <span className="text-sm font-normal text-text-secondary">/ {number(limit)}</span></>}</p></div>;
export default Subscription;
