const Checkbox = ({ id, label, hint, error, className = "", ...props }) => {
  const inputId = id || props.name;
  return <div className={className}>
    <label htmlFor={inputId} className="inline-flex cursor-pointer items-start gap-2.5 text-sm text-text-primary">
      <input id={inputId} type="checkbox" aria-invalid={Boolean(error)} aria-describedby={[hint && `${inputId}-hint`, error && `${inputId}-error`].filter(Boolean).join(" ") || undefined}
        className="mt-0.5 h-4 w-4 rounded border-border text-brand-600 focus:ring-2 focus:ring-focus/30 disabled:cursor-not-allowed disabled:opacity-60" {...props} />
      <span>{label}</span>
    </label>
    {hint ? <p id={`${inputId}-hint`} className="ml-[1.625rem] mt-1 text-xs text-text-secondary">{hint}</p> : null}
    {error ? <p id={`${inputId}-error`} className="ml-[1.625rem] mt-1 text-xs text-danger" role="alert">{error}</p> : null}
  </div>;
};
export default Checkbox;
