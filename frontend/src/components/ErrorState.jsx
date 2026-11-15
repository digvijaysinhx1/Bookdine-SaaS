import Button from "./Button.jsx";
const ErrorState = ({ title = "Unable to load this content", description = "Please try again.", onRetry, retryLabel = "Try again", className = "" }) => (
  <div className={`rounded-card border border-danger/30 bg-surface p-6 text-center ${className}`} role="alert">
    <h2 className="text-base font-semibold text-text-primary">{title}</h2>
    {description ? <p className="mt-1 text-sm text-text-secondary">{description}</p> : null}
    {onRetry ? <Button variant="secondary" className="mt-4" onClick={onRetry}>{retryLabel}</Button> : null}
  </div>
);
export default ErrorState;
