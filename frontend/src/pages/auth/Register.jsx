import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import Button from "../../components/Button.jsx";
import ErrorMessage from "../../components/ErrorMessage.jsx";
import { ROUTES } from "../../constants/routes.js";
import { useAuth } from "../../hooks/useAuth.js";

const fields = [
  ["owner_name", "Your name", "text"], ["owner_email", "Email", "email"],
  ["owner_phone", "Your phone", "tel"], ["password", "Password", "password"],
  ["restaurant_name", "Restaurant name", "text"], ["restaurant_phone", "Restaurant phone", "tel"],
  ["restaurant_address", "Restaurant address", "text"],
];

const Register = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { register, login, isSubmitting } = useAuth();
  const [form, setForm] = useState(Object.fromEntries(fields.map(([key]) => [key, ""])));
  const [error, setError] = useState("");
  const requestedPlan = searchParams.get("plan");
  const plan = ["starter", "growth"].includes(requestedPlan) ? requestedPlan : "starter";
  const requestedBilling = searchParams.get("billing");
  const billing = ["monthly", "yearly"].includes(requestedBilling) ? requestedBilling : "monthly";
  const submit = async (event) => {
    event.preventDefault(); setError("");
    try { await register({ ...form, owner_email: form.owner_email.trim(), owner_name: form.owner_name.trim(), owner_phone: form.owner_phone.trim(), restaurant_name: form.restaurant_name.trim(), restaurant_phone: form.restaurant_phone.trim(), restaurant_address: form.restaurant_address.trim(), plan_slug: plan, billing_interval: billing }); navigate(ROUTES.dashboard, { replace: true }); }
    catch (exception) {
      if (exception.code === "DUPLICATE_EMAIL") {
        try { await login({ email: form.owner_email.trim(), password: form.password }); navigate(ROUTES.dashboard, { replace: true }); return; }
        catch { setError("An account with this email already exists. Sign in with the owner account to continue."); return; }
      }
      setError(exception.message || "Could not create your restaurant account.");
    }
  };
  return <section className="rounded-2xl border border-border bg-surface p-6 shadow-sm sm:p-8">
    <h1 className="text-xl font-semibold text-text-primary">Create your restaurant account</h1>
    <p className="mb-4 mt-1 text-sm text-text-secondary">Create your owner account and restaurant profile to continue.</p>
    <div className="mb-5 flex items-center justify-between rounded-control bg-brand-50 px-4 py-3 text-sm"><span className="font-medium capitalize">Selected plan: {plan} · {billing}</span><Link className="font-semibold text-brand-700 hover:underline" to="/pricing">Change</Link></div>
    {error && <ErrorMessage title="Could not create account" message={error} className="mb-4" />}
    <form onSubmit={submit} className="space-y-4">
      {fields.map(([key,label,type])=><label key={key} className="block text-sm font-medium">{label}<input required maxLength={key.includes("address")?300:120} type={type} autoComplete={key==="owner_email"?"email":key==="password"?"new-password":"on"} minLength={key==="password"?8:undefined} value={form[key]} onChange={(event)=>setForm((current)=>({...current,[key]:event.target.value}))} className="mt-1 block w-full rounded-control border border-border bg-white px-3 py-2" /></label>)}
      <Button type="submit" className="w-full" isLoading={isSubmitting}>Create account</Button>
    </form>
    <p className="mt-5 text-center text-sm text-text-secondary">Already have an account? <Link className="font-medium text-brand-700 hover:underline" to={`${ROUTES.login}?plan=${plan}&billing=${billing}`}>Sign in</Link></p>
  </section>;
};

export default Register;
