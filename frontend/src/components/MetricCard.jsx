import Loader from "./Loader.jsx";
const MetricCard = ({ label, value, trend, icon, loading = false, className = "" }) => (
  <article className={`min-w-0 rounded-card border border-border bg-surface p-5 shadow-card ${className}`}>
    <div className="flex items-start justify-between gap-3">
      <p className="text-sm font-medium text-text-secondary">{label}</p>
      {icon ? <span className="shrink-0 text-text-secondary" aria-hidden="true">{icon}</span> : null}
    </div>
    {loading ? <Loader variant="inline" label="Loading" size="sm" className="mt-3" /> : <>
      <p className="mt-2 break-words text-2xl font-semibold tabular-nums text-text-primary sm:text-3xl">{value ?? "—"}</p>
      {trend ? <p className="mt-1 text-xs text-text-secondary">{trend}</p> : null}
    </>}
  </article>
);
export default MetricCard;
