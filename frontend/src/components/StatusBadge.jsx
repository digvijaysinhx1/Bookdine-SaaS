const STATUS_STYLES = {
  PENDING: "border-amber-200 bg-amber-50 text-amber-800",
  CONFIRMED: "border-blue-200 bg-blue-50 text-blue-800",
  SEATED: "border-violet-200 bg-violet-50 text-violet-800",
  COMPLETED: "border-green-200 bg-green-50 text-green-800",
  NO_SHOW: "border-orange-200 bg-orange-50 text-orange-800",
  CANCELLED: "border-red-200 bg-red-50 text-red-800",
  ACTIVE: "border-green-200 bg-green-50 text-green-800",
  INACTIVE: "border-slate-200 bg-slate-100 text-slate-700",
  SUCCESS: "border-green-200 bg-green-50 text-green-800",
  FAILED: "border-red-200 bg-red-50 text-red-800",
  PROCESSING: "border-blue-200 bg-blue-50 text-blue-800",
  SUSPENDED: "border-orange-200 bg-orange-50 text-orange-800",
};
const labelFor = (value) => String(value ?? "Unknown").replaceAll("_", " ").toLowerCase().replace(/\b\w/g, (letter) => letter.toUpperCase());
const StatusBadge = ({ status, className = "" }) => {
  const key = String(status ?? "").trim().toUpperCase();
  return <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${STATUS_STYLES[key] || "border-slate-200 bg-slate-50 text-slate-700"} ${className}`}>{labelFor(status)}</span>;
};
export default StatusBadge;
