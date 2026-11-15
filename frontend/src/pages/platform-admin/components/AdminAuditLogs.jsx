import AuditLogList from "../../../components/AuditLogList.jsx";
export default function AdminAuditLogs({ token }) { return <AuditLogList endpoint="/platform-admin/audit-logs" token={token} platform title="Platform audit logs" description="Review privileged and restaurant activity across Bookdine." />; }
