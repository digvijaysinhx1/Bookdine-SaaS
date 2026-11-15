import { useCallback, useEffect, useState } from "react";
import Button from "../../../components/Button.jsx";
import Card from "../../../components/Card.jsx";
import PageHeader from "../../../components/PageHeader.jsx";
import Loader from "../../../components/Loader.jsx";
import ErrorState from "../../../components/ErrorState.jsx";
import { platformAdminRequest } from "../../../services/platformAdminService.js";
import AdminActivityFeed from "./AdminActivityFeed.jsx";

const AdminActivityPage = ({ token }) => {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    setLoading(true); setError("");
    try { const response = await platformAdminRequest("/overview", token); setItems(response.data?.recent_activity || []); }
    catch (exception) { setError(exception.message || "Unable to load platform activity"); }
    finally { setLoading(false); }
  }, [token]);
  useEffect(() => { load(); }, [load]);
  return <div className="space-y-5">
    <PageHeader title="Activity" description="Recent platform events recorded by Bookdine." action={<Button variant="secondary" onClick={load} disabled={loading}>Refresh</Button>} />
    {error ? <ErrorState title="Platform activity could not be loaded" description={error} onRetry={load} /> : <Card title="Recent platform activity" description="Latest events available from the existing platform activity feed.">{loading ? <Loader variant="section" label="Loading activity…" /> : <AdminActivityFeed items={items} />}</Card>}
  </div>;
};
export default AdminActivityPage;
