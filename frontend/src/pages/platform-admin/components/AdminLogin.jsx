import { useState } from "react";
import Button from "../../../components/Button.jsx";
import Input from "../../../components/Input.jsx";
import Alert from "../../../components/Alert.jsx";
import Card from "../../../components/Card.jsx";
import { Link } from "react-router-dom";
import { ROUTES } from "../../../constants/routes.js";

const AdminLogin = ({ onLogin }) => {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (event) => {
    event.preventDefault(); setError(""); setBusy(true);
    try { await onLogin(email, password); }
    catch (exception) { setError(exception.message || "Sign in failed"); }
    finally { setBusy(false); }
  };
  return <main className="flex min-h-screen items-center justify-center bg-background px-4 py-10">
    <div className="w-full max-w-md">
      <header className="mb-6 text-center"><p className="text-xs font-semibold uppercase tracking-[0.16em] text-brand-700">Bookdine</p><h1 className="mt-2 text-2xl font-semibold">Platform administration</h1><p className="mt-2 text-sm text-text-secondary">Sign in with your platform administrator account.</p></header>
      <Card contentClassName="p-5 sm:p-7">
        <form onSubmit={submit} className="space-y-4">
          <Input id="platform-admin-email" label="Email" type="email" autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} required />
          <Input id="platform-admin-password" label="Password" type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required />
          <div className="-mt-1 text-right"><Link className="text-sm font-medium text-brand-700 hover:underline" to={`${ROUTES.forgotPassword}?from=platform-admin`}>Forgot password?</Link></div>
          {error ? <Alert variant="error" title="Sign in failed">{error}</Alert> : null}
          <Button type="submit" className="w-full" isLoading={busy}>Sign in</Button>
        </form>
      </Card>
    </div>
  </main>;
};
export default AdminLogin;
