const Input = ({
  id,
  label,
  type = "text",
  error,
  hint,
  required = false,
  endAdornment,
  className = "",
  inputClassName = "",
  ...props
}) => {
  const inputId = id || props.name;

  return (
    <div className={`space-y-1.5 ${className}`}>
      {label ? (
        <label htmlFor={inputId} className="block text-sm font-medium text-text-primary">
          {label}{required ? <span className="ml-1 text-danger" aria-hidden="true">*</span> : null}
          {required ? <span className="sr-only"> (required)</span> : null}
        </label>
      ) : null}

      <div className="relative">
        <input
          id={inputId}
          type={type}
          aria-invalid={Boolean(error)}
          aria-required={required || undefined}
          aria-describedby={[hint && `${inputId}-hint`, error && `${inputId}-error`].filter(Boolean).join(" ") || undefined}
          className={`w-full rounded-control border bg-surface px-3 py-2.5 text-sm text-text-primary placeholder:text-text-secondary/70 transition-colors focus:border-focus focus:outline-none focus:ring-2 focus:ring-focus/20 disabled:cursor-not-allowed disabled:bg-surface-muted disabled:text-text-secondary ${
            error ? "border-danger" : "border-border"
          } ${endAdornment ? "pr-11" : ""} ${inputClassName}`}
          {...props}
        />

        {endAdornment ? (
          <div className="absolute inset-y-0 right-0 flex items-center pr-3">
            {endAdornment}
          </div>
        ) : null}
      </div>

      {hint && !error ? (
        <p id={`${inputId}-hint`} className="text-xs text-text-secondary">
          {hint}
        </p>
      ) : null}

      {error ? (
        <p id={`${inputId}-error`} className="text-xs text-danger" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
};

export default Input;
