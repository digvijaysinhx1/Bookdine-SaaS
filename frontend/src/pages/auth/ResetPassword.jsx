import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import Alert from "../../components/Alert.jsx";
import Button from "../../components/Button.jsx";
import Input from "../../components/Input.jsx";
import { ROUTES } from "../../constants/routes.js";
import { clearRecoverySession, getRecoveredAccountLoginPath, inspectRecoverySession, updateRecoveredPassword } from "../../services/passwordRecoveryService.js";
import { validateNewPassword } from "../../utils/validation.js";
import { useAuth } from "../../hooks/useAuth.js";

export default function ResetPassword() {
  const navigate = useNavigate();
  const { setRecoveryActive } = useAuth();
  const [checking, setChecking] = useState(true);
  const [validSession, setValidSession] = useState(false);
  const [busy, setBusy] = useState(false);
  const [complete, setComplete] = useState(false);
  const [loginPath, setLoginPath] = useState(ROUTES.login);
  const [error, setError] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [confirmError, setConfirmError] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  useEffect(() => {
    let mounted = true;
    inspectRecoverySession().then(async (recovery) => {
      if (mounted) setValidSession(Boolean(recovery));
      if (!recovery) {
        await clearRecoverySession().catch(() => {});
        if (mounted) setRecoveryActive(false);
      }
    }).catch(() => {
      if (mounted) setValidSession(false);
    }).finally(() => { if (mounted) setChecking(false); });
    return () => { mounted = false; };
  }, [setRecoveryActive]);

  const submit = async (event) => {
    event.preventDefault();
    if (busy) return;
    const nextPasswordError = validateNewPassword(password);
    const nextConfirmError = !confirmPassword ? "Please confirm your new password." : password !== confirmPassword ? "Passwords do not match." : "";
    setPasswordError(nextPasswordError);
    setConfirmError(nextConfirmError);
    setError("");
    if (nextPasswordError || nextConfirmError) return;

    setBusy(true);
    try {
      const recovery = await inspectRecoverySession();
      if (!recovery) {
        setValidSession(false);
        await clearRecoverySession().catch(() => {});
        setRecoveryActive(false);
        setError("This reset link is invalid, expired, or has already been used. Request a new link to continue.");
        return;
      }
      try { setLoginPath(await getRecoveredAccountLoginPath(recovery.session.access_token)); }
      catch { setLoginPath(ROUTES.login); }
      const { error: updateError } = await updateRecoveredPassword(password);
      if (updateError) throw updateError;
      await clearRecoverySession();
      setRecoveryActive(false);
      setValidSession(false);
      setComplete(true);
    } catch {
      const recovery = await inspectRecoverySession().catch(() => null);
      if (!recovery) {
        await clearRecoverySession().catch(() => {});
        setRecoveryActive(false);
        setValidSession(false);
      }
      setError("We couldn't update your password. The link may have expired or already been used. Request a new reset link and try again.");
    } finally { setBusy(false); }
  };

  if (checking) return <div className="rounded-2xl border border-border bg-surface p-8 text-center text-sm text-text-secondary">Checking your secure reset link…</div>;
  if (complete) return <section className="rounded-2xl border border-border bg-surface p-6 shadow-sm sm:p-8">
    <Alert variant="success" title="Password updated">Your Bookdine password has been updated. Sign in with your new password to continue.</Alert>
    <Button className="mt-5 w-full" size="lg" onClick={() => navigate(loginPath, { replace: true, state: { message: "Your password was updated. Sign in with your new password.", passwordResetCompleted: true } })}>Continue to login</Button>
  </section>;
  if (!validSession) return <section className="rounded-2xl border border-border bg-surface p-6 shadow-sm sm:p-8">
    <Alert variant="error" title="Reset link unavailable">{error || "This reset link is invalid, expired, or has already been used. Request a new link to continue."}</Alert>
    <p className="mt-5 text-center text-sm"><Link className="font-medium text-brand-700 hover:underline" to={ROUTES.forgotPassword}>Request a new reset link</Link></p>
    <p className="mt-3 text-center text-sm"><Link className="text-text-secondary hover:underline" to={ROUTES.login}>Back to login</Link></p>
  </section>;

  return <section className="rounded-2xl border border-border bg-surface p-6 shadow-sm sm:p-8">
    <div className="mb-6"><h1 className="text-xl font-semibold text-text-primary">Set a new password</h1><p className="mt-2 text-sm text-text-secondary">Choose a password with at least 8 characters.</p></div>
    {error ? <Alert variant="error" title="Unable to update password" className="mb-5">{error}</Alert> : null}
    <form className="space-y-5" onSubmit={submit} noValidate>
      <Input id="new-password" label="New password" type={showPassword ? "text" : "password"} autoComplete="new-password" value={password} onChange={(event) => { setPassword(event.target.value); setPasswordError(""); setError(""); }} error={passwordError} disabled={busy} required endAdornment={<button type="button" className="rounded-md p-1 text-text-secondary hover:text-text-primary" aria-label={showPassword ? "Hide password" : "Show password"} onClick={() => setShowPassword((value) => !value)}>{showPassword ? "Hide" : "Show"}</button>} />
      <Input id="confirm-password" label="Confirm new password" type={showConfirm ? "text" : "password"} autoComplete="new-password" value={confirmPassword} onChange={(event) => { setConfirmPassword(event.target.value); setConfirmError(""); setError(""); }} error={confirmError} disabled={busy} required endAdornment={<button type="button" className="rounded-md p-1 text-text-secondary hover:text-text-primary" aria-label={showConfirm ? "Hide password" : "Show password"} onClick={() => setShowConfirm((value) => !value)}>{showConfirm ? "Hide" : "Show"}</button>} />
      <Button type="submit" className="w-full" size="lg" isLoading={busy}>Update password</Button>
    </form>
  </section>;
}
