import { useCallback, useEffect, useState } from "react";
import { useAuth } from "../../hooks/useAuth.js";
import { createStaff, getStaff } from "../../services/staffService.js";
import Button from "../../components/Button.jsx";
import Alert from "../../components/Alert.jsx";
import Input from "../../components/Input.jsx";
import Select from "../../components/Select.jsx";
import Loader from "../../components/Loader.jsx";
import ErrorState from "../../components/ErrorState.jsx";
import EmptyState from "../../components/EmptyState.jsx";
import Card from "../../components/Card.jsx";
import PageContainer from "../../components/PageContainer.jsx";
import PageHeader from "../../components/PageHeader.jsx";
import Dialog from "../../components/Dialog.jsx";
import StatusBadge from "../../components/StatusBadge.jsx";
import { ROLE_LABELS, ROLES } from "../../constants/roles.js";
import { ResponsiveTable, Table, TableHeader, TableBody, TableRow, TableHead, TableCell, TableCaption } from "../../components/Table.jsx";

const emptyForm = () => ({ name: "", email: "", phone: "", password: "", role: ROLES.STAFF });
const Staff = () => {
  const { accessToken } = useAuth();
  const [staff, setStaff] = useState([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState(emptyForm);

  const loadStaff = useCallback(async ({ showLoading = true } = {}) => {
    if (showLoading) setLoading(true);
    setError("");
    try { setStaff(await getStaff(accessToken)); }
    catch (err) { setError(err.message || "Unable to load staff accounts"); }
    finally { if (showLoading) setLoading(false); }
  }, [accessToken]);
  useEffect(() => { loadStaff(); }, [loadStaff]);

  const handleSubmit = async (event) => {
    event.preventDefault(); setError(""); setSuccess(""); setSubmitting(true);
    try {
      await createStaff(accessToken, form);
      setForm(emptyForm()); setShowCreate(false);
      setSuccess("Staff account created. Share the temporary password securely with the staff member.");
      await loadStaff({ showLoading: false });
    } catch (err) { setError(err.message || "Unable to create staff account"); }
    finally { setSubmitting(false); }
  };

  return <PageContainer flush className="max-w-none">
    <div className="mx-auto max-w-7xl space-y-6">
      <PageHeader title="Staff management" description="Manage your restaurant team and their roles." action={<Button onClick={() => { setError(""); setShowCreate(true); }}>Add staff member</Button>} />
      {error && !showCreate && staff.length > 0 ? <Alert variant="error" title="Staff management update failed">{error}</Alert> : null}
      {success ? <Alert variant="success">{success}</Alert> : null}

      <Card title="Restaurant team" description="Team members assigned to this restaurant." actions={<Button variant="secondary" size="sm" onClick={() => loadStaff()} disabled={loading}>Refresh</Button>} contentClassName="p-0">
        {loading ? <Loader variant="section" label="Loading staff…" /> : error && staff.length === 0 ? <div className="p-4 sm:p-6"><ErrorState title="Staff could not be loaded" description={error} onRetry={() => loadStaff()} /></div> : staff.length === 0 ? <div className="p-4 sm:p-6"><EmptyState title="No staff members yet" description="Add staff accounts for your restaurant team." action={<Button onClick={() => { setError(""); setShowCreate(true); }}>Add staff member</Button>} /></div> : <>
          <div className="hidden md:block"><ResponsiveTable className="rounded-none border-0"><Table><TableCaption className="sr-only">Restaurant staff members</TableCaption><TableHeader><TableRow><TableHead>Name</TableHead><TableHead>Email</TableHead><TableHead>Phone</TableHead><TableHead>Role</TableHead><TableHead>Status</TableHead></TableRow></TableHeader>
            <TableBody>{staff.map((member) => <TableRow key={member.email}><TableCell className="font-medium">{member.name}</TableCell><TableCell>{member.email}</TableCell><TableCell>{member.phone || "—"}</TableCell><TableCell>{ROLE_LABELS[member.role] || member.role}</TableCell><TableCell><StatusBadge status={member.is_active === false ? "inactive" : "active"} /></TableCell></TableRow>)}</TableBody>
          </Table></ResponsiveTable></div>
          <ul className="divide-y divide-border md:hidden" aria-label="Restaurant staff">
            {staff.map((member) => <li key={member.email} className="p-4"><div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="truncate font-semibold text-text-primary">{member.name}</p><p className="mt-1 break-all text-sm text-text-secondary">{member.email}</p>{member.phone ? <p className="mt-1 text-sm text-text-secondary">{member.phone}</p> : null}<p className="mt-2 text-xs font-medium text-text-secondary">{ROLE_LABELS[member.role] || member.role}</p></div><StatusBadge status={member.is_active === false ? "inactive" : "active"} /></div></li>)}
          </ul>
        </>}
      </Card>
    </div>

    <Dialog open={showCreate} onClose={() => !submitting && setShowCreate(false)} title="Add staff member" description="Create a restaurant account with an assigned role." size="md" closeOnBackdrop={!submitting} closeOnEscape={!submitting}>
      {error ? <Alert variant="error" className="mb-4">{error}</Alert> : null}
      <form onSubmit={handleSubmit} className="grid gap-4 sm:grid-cols-2">
        <Input id="staff-name" label="Full name" value={form.name} maxLength={120} onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))} required />
        <Input id="staff-email" label="Email" type="email" autoComplete="email" value={form.email} onChange={(event) => setForm((current) => ({ ...current, email: event.target.value }))} required />
        <Input id="staff-phone" label="Phone" type="tel" autoComplete="tel" value={form.phone} maxLength={30} onChange={(event) => setForm((current) => ({ ...current, phone: event.target.value }))} required />
        <Input id="staff-password" label="Temporary password" type="password" autoComplete="new-password" minLength={12} maxLength={128} hint="At least 12 characters. Share it securely after account creation." value={form.password} onChange={(event) => setForm((current) => ({ ...current, password: event.target.value }))} required />
        <Select id="staff-role" label="Role" value={form.role} onChange={(event) => setForm((current) => ({ ...current, role: event.target.value }))} required className="sm:col-span-2"><option value={ROLES.STAFF}>Staff</option><option value={ROLES.MANAGER}>Manager</option></Select>
        <div className="flex flex-col-reverse gap-2 pt-2 sm:col-span-2 sm:flex-row sm:justify-end"><Button type="button" variant="secondary" onClick={() => setShowCreate(false)} disabled={submitting}>Cancel</Button><Button type="submit" isLoading={submitting}>Create account</Button></div>
      </form>
    </Dialog>
  </PageContainer>;
};

export default Staff;
