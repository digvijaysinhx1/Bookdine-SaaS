const FormField = ({ id, label, hint, error, required = false, children, className = "" }) => (
  <div className={`space-y-1.5 ${className}`}>
    {label ? <label htmlFor={id} className="block text-sm font-medium text-text-primary">{label}{required ? <><span className="ml-1 text-danger" aria-hidden="true">*</span><span className="sr-only"> (required)</span></> : null}</label> : null}
    {children}
    {hint ? <p id={`${id}-hint`} className="text-xs text-text-secondary">{hint}</p> : null}
    {error ? <p id={`${id}-error`} className="text-xs text-danger" role="alert">{error}</p> : null}
  </div>
);
export default FormField;
