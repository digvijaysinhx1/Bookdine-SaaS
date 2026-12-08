import { useCallback, useEffect, useRef, useState } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import Alert from "../../components/Alert.jsx";
import Button from "../../components/Button.jsx";
import Loader from "../../components/Loader.jsx";
import { useAuth } from "../../hooks/useAuth.js";
import { getOnboardingStatus } from "../../services/onboardingService.js";
import { createSubscriptionCheckout, getPublicPlans, getSubscription, verifySubscriptionPayment } from "../../services/subscriptionService.js";

const PAYMENT_KEY = "bookdine:pending-subscription-payment";
const requestKey = (plan, billing) => `bookdine:subscription-checkout:${plan}:${billing}`;
const uuid = () => globalThis.crypto?.randomUUID?.() || "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (ch) => { const n = Math.random() * 16 | 0; return (ch === "x" ? n : (n & 3) | 8).toString(16); });
const loadRazorpay = () => new Promise((resolve, reject) => {
  if (window.Razorpay) return resolve();
  let script = document.querySelector('script[data-razorpay-checkout="true"]');
  if (script) { script.addEventListener("load", resolve, { once: true }); script.addEventListener("error", reject, { once: true }); return; }
  script = document.createElement("script"); script.src = "https://checkout.razorpay.com/v1/checkout.js"; script.dataset.razorpayCheckout = "true"; script.onload = resolve; script.onerror = reject; document.body.appendChild(script);
});
const priceLabel = (price) => price?.is_custom ? "Custom Plan / Managed by Bookdine" : price ? `${new Intl.NumberFormat("en-IN", { style: "currency", currency: price.currency, maximumFractionDigits: 0 }).format(price.amount_minor / 100)} / ${price.billing_interval}` : "Price unavailable";

export default function PlanCheckout() {
  const { accessToken } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const planSlug = params.get("plan"); const interval = params.get("billing");
  const [state, setState] = useState({ loading: true, error: "", plans: [], onboarding: null, message: "", busy: false, pending: null });
  const checkoutLock = useRef(false); const verificationLock = useRef(false);
  const selected = state.plans.find((item) => item.slug === planSlug);
  const selectedPrice = selected?.pricing?.find((item) => item.billing_interval === interval && item.is_active);

  const load = useCallback(async () => {
    try {
      const [onboardingResult, plansResult, subscriptionResult] = await Promise.all([getOnboardingStatus(accessToken), getPublicPlans(), getSubscription(accessToken)]);
      const currentSubscription = subscriptionResult.data.subscription;
      if (currentSubscription.status === "active" && currentSubscription.plan?.slug === planSlug && currentSubscription.billing_interval === interval) {
        navigate(onboardingResult.data.completed ? "/dashboard" : "/onboarding", { replace: true });
        return;
      }
      setState((current) => ({ ...current, loading: false, onboarding: onboardingResult.data, plans: plansResult.data || [], error: "" }));
      const saved = sessionStorage.getItem(PAYMENT_KEY);
      if (saved) {
        const pending = JSON.parse(saved);
        if (pending?.razorpay_order_id && pending?.razorpay_payment_id && pending?.razorpay_signature && pending.plan_slug === planSlug && pending.billing_interval === interval) setState((current) => ({ ...current, pending }));
      }
    } catch (error) { setState((current) => ({ ...current, loading: false, error: error.message || "Unable to load the selected plan." })); }
  }, [accessToken, interval, navigate, planSlug]);
  useEffect(() => { void load(); }, [load]);

  const verify = useCallback(async (result) => {
    if (!result || verificationLock.current) return;
    verificationLock.current = true; setState((current) => ({ ...current, busy: true, message: "Confirming your payment…", error: "" }));
    try {
      const response = await verifySubscriptionPayment(accessToken, { razorpay_order_id: result.razorpay_order_id, razorpay_payment_id: result.razorpay_payment_id, razorpay_signature: result.razorpay_signature });
      if (response.data.status === "captured") {
        sessionStorage.removeItem(requestKey(planSlug, interval)); sessionStorage.removeItem(PAYMENT_KEY);
        const complete = state.onboarding?.completed;
        setState((current) => ({ ...current, busy: false, pending: null, message: "Payment confirmed. Your plan is active." }));
        navigate(complete ? "/dashboard" : "/onboarding", { replace: true });
      } else if (response.data.status === "failed") {
        sessionStorage.removeItem(requestKey(planSlug, interval)); sessionStorage.removeItem(PAYMENT_KEY);
        setState((current) => ({ ...current, busy: false, pending: null, message: "Payment was not completed. Your subscription has not changed. You can retry checkout." }));
      } else setState((current) => ({ ...current, busy: false, pending: result, message: "Payment is still being confirmed. Retry verification shortly." }));
    } catch (error) { setState((current) => ({ ...current, busy: false, pending: result, error: error.message || "Payment verification is temporarily unavailable. Retry safely." })); }
    finally { verificationLock.current = false; }
  }, [accessToken, interval, navigate, planSlug, state.onboarding?.completed]);

  useEffect(() => { if (state.pending) void verify(state.pending); }, [state.pending, verify]);

  const startCheckout = async () => {
    if (checkoutLock.current || state.busy) return;
    checkoutLock.current = true; setState((current) => ({ ...current, busy: true, error: "", message: "Preparing secure checkout…" }));
    try {
      const storageKey = requestKey(planSlug, interval);
      const checkoutRequestId = sessionStorage.getItem(storageKey) || uuid();
      sessionStorage.setItem(storageKey, checkoutRequestId);
      const response = await createSubscriptionCheckout(accessToken, { plan_slug: planSlug, billing_interval: interval, checkout_request_id: checkoutRequestId });
      await loadRazorpay();
      const checkout = response.data;
      const widget = new window.Razorpay({ key: checkout.key_id, order_id: checkout.order_id, amount: checkout.amount, currency: checkout.currency, name: "Bookdine", description: `${checkout.plan.name} · ${checkout.billing_interval}`, handler: (result) => { checkoutLock.current = false; const pending = { ...result, plan_slug: planSlug, billing_interval: interval }; sessionStorage.setItem(PAYMENT_KEY, JSON.stringify(pending)); setState((current) => ({ ...current, pending, busy: false })); }, modal: { ondismiss: () => { checkoutLock.current = false; setState((current) => ({ ...current, busy: false, message: "Checkout closed. Your plan has not changed." })); } }, theme: { color: "#4f46e5" } });
      widget.on("payment.failed", () => { checkoutLock.current = false; setState((current) => ({ ...current, busy: false, message: "Payment failed. Your plan has not changed. You can retry checkout." })); });
      setState((current) => ({ ...current, busy: false, message: "" })); widget.open();
    } catch (error) { checkoutLock.current = false; setState((current) => ({ ...current, busy: false, error: error.message || "Checkout could not be started. Please retry." })); }
  };

  if (state.loading) return <div className="flex min-h-screen items-center justify-center"><Loader label="Preparing your plan…" /></div>;
  if (!planSlug || !interval || !["starter", "growth"].includes(planSlug) || !["monthly", "yearly"].includes(interval)) return <Navigate to="/pricing" replace />;
  if (!selected) return <main className="mx-auto max-w-xl p-6">{state.error ? <Alert variant="error">{state.error}</Alert> : <Loader label="Loading plan details…" />}</main>;
  return <main className="mx-auto flex min-h-screen max-w-xl items-center px-4 py-10"><section className="w-full rounded-2xl border border-border bg-surface p-6 shadow-sm sm:p-8"><Link to="/pricing" className="text-sm font-semibold text-brand-700">← Change plan</Link><p className="mt-6 text-sm font-semibold uppercase tracking-wide text-brand-700">Bookdine secure checkout</p><h1 className="mt-2 text-2xl font-bold">{selected.name} · {interval}</h1><p className="mt-3 text-lg font-semibold">{priceLabel(selectedPrice)}</p><p className="mt-4 text-sm text-text-secondary">Your plan becomes active only after Bookdine verifies the payment. Your restaurant setup will continue after confirmation.</p>{state.error ? <Alert className="mt-5" variant="error">{state.error}</Alert> : null}{state.message ? <Alert className="mt-5" variant={state.message.includes("confirmed") ? "success" : "info"}>{state.message}</Alert> : null}<Button className="mt-6 w-full" size="lg" disabled={state.busy || !selectedPrice} isLoading={state.busy} onClick={state.pending ? () => verify(state.pending) : startCheckout}>{state.pending ? "Retry verification" : "Continue to payment"}</Button><p className="mt-5 text-center text-xs text-text-secondary">Checkout and payment verification use Bookdine’s existing Razorpay integration.</p></section></main>;
}
