const EmptyState = ({ title = "Nothing here yet", description, action, icon, className = "" }) => (
  <div className={`flex min-h-40 flex-col items-center justify-center rounded-card border border-dashed border-border bg-surface px-6 py-10 text-center ${className}`}>
    {icon ? <div className="mb-3 text-text-secondary" aria-hidden="true">{icon}</div> : null}
    <h2 className="text-base font-semibold text-text-primary">{title}</h2>
    {description ? <p className="mt-1 max-w-md text-sm text-text-secondary">{description}</p> : null}
    {action ? <div className="mt-4">{action}</div> : null}
  </div>
);
export default EmptyState;
