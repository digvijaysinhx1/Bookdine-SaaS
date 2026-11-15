import EmptyState from "../../../components/EmptyState.jsx";

const readableAction = (action = "Platform activity") => String(action).replace(/[._-]+/g, " ").trim().replace(/\b\w/g, (letter) => letter.toUpperCase());
const formatTimestamp = (value) => {
  if (!value) return "Time unavailable";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Time unavailable" : date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
};
const AdminActivityFeed = ({ items = [], emptyTitle = "No platform activity yet", emptyDescription = "Recorded platform events will appear here." }) => {
  if (!items.length) return <EmptyState title={emptyTitle} description={emptyDescription} className="border-0 bg-transparent shadow-none" />;
  return <ol className="divide-y divide-border">
    {items.map((event, index) => {
      const context = event.details?.name || event.details?.slug;
      return <li key={event.id || `${event.action}-${event.created_at}-${index}`} className="flex min-w-0 gap-3 py-4 first:pt-0 last:pb-0">
        <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-50 text-xs font-semibold text-brand-800" aria-hidden="true">{String(event.target_type || "A").slice(0, 1).toUpperCase()}</span>
        <div className="min-w-0 flex-1"><p className="text-sm font-medium text-text-primary">{readableAction(event.action)}</p><p className="mt-0.5 text-xs text-text-secondary">{event.target_type ? readableAction(event.target_type) : "Platform event"}{context ? ` · ${context}` : ""}</p></div>
        <time className="shrink-0 pt-0.5 text-right text-xs text-text-secondary" dateTime={event.created_at}>{formatTimestamp(event.created_at)}</time>
      </li>;
    })}
  </ol>;
};
export default AdminActivityFeed;
