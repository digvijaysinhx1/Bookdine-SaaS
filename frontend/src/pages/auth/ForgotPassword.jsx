import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import Alert from "../../components/Alert.jsx";
import Button from "../../components/Button.jsx";
import Input from "../../components/Input.jsx";
import { ROUTES } from "../../constants/routes.js";
import { requestPasswordReset } from "../../services/passwordRecoveryService.js";
import { validateEmail } from "../../utils/validation.js";

const SUCCESS_MESSAGE = "If an account exists with this email address, you will receive a password reset link shortly. Please check your inbox.";

export default function ForgotPassword() {
  const [searchParams] = useSearchParams();
  const [email, setEmail] = useState("");
  const [emailError, setEmailError] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event) => {
    event.preventDefault();
    if (busy || sent) return;
    const validationError = validateEmail(email);
    setEmailError(validationError);
    setError("");
    if (validationError) return;

    setBusy(true);
    try {
      await requestPasswordReset(email.trim());
      setSent(true);
    } catch {
      setError("We couldn't send a reset link right now. Please try again shortly.");
    } finally { setBusy(false); }
  };

  return <section className="rounded-2xl border border-border bg-surface p-6 shadow-sm sm:p-8">
    <div className="mb-6">
      <h1 className="text-xl font-semibold text-text-primary">Forgot your password?</h1>
      <p className="mt-2 text-sm text-text-secondary">Enter the email address associated with your Bookdine account.</p>
    </div>
    {sent ? <Alert variant="success" title="Check your inbox">{SUCCESS_MESSAGE}</Alert> : <>
      {error ? <Alert variant="error" title="Unable to send reset link" className="mb-5">{error}</Alert> : null}
      <form className="space-y-5" onSubmit={submit} noValidate>
        <Input id="recovery-email" name="email" type="email" label="Email" autoComplete="email" placeholder="you@restaurant.com" value={email} onChange={(event) => { setEmail(event.target.value); setEmailError(""); setError(""); }} error={emailError} disabled={busy} required />
        <Button type="submit" className="w-full" size="lg" isLoading={busy}>Send reset link</Button>
      </form>
    </>}
    <p className="mt-5 text-center text-sm text-text-secondary"><Link className="font-medium text-brand-700 hover:underline" to={searchParams.get("from") === "platform-admin" ? ROUTES.platformLogin : ROUTES.login}>Back to login</Link></p>
  </section>;
}
