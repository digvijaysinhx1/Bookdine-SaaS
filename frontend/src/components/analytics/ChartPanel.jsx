import Card from "../Card.jsx";
import EmptyState from "../EmptyState.jsx";
import ErrorState from "../ErrorState.jsx";
import Loader from "../Loader.jsx";

export default function ChartPanel({ title, description, loading = false, error = "", onRetry, empty = false, children, actions }) {
  return (
    <Card
      title={title}
      description={description}
      actions={actions}
      className="min-w-0"
      contentClassName="min-w-0 p-4 sm:p-5"
    >
      {loading ? (
        <div className="flex h-[280px] flex-col items-center justify-center rounded-control bg-surface-muted" role="status" aria-live="polite">
          <Loader variant="inline" size="sm" label={`Loading ${title.toLowerCase()}…`} />
          <div className="mt-5 h-28 w-full max-w-md animate-pulse rounded-lg bg-slate-200/70" aria-hidden="true" />
        </div>
      ) : error ? (
        <ErrorState title={`${title} unavailable`} description={error} onRetry={onRetry} className="min-h-[280px]" />
      ) : empty ? (
        <EmptyState title="No reservations found" description="There is no data for this chart in the selected period." className="min-h-[280px]" />
      ) : children}
    </Card>
  );
}
