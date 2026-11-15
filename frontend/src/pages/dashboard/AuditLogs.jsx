import AuditLogList from "../../components/AuditLogList.jsx";
import { useAuth } from "../../hooks/useAuth.js";

export default function AuditLogs() {
  const { accessToken } = useAuth();
  return <AuditLogList endpoint="/audit-logs" token={accessToken} title="Audit logs" description="Review changes made in your restaurant workspace." />;
}
