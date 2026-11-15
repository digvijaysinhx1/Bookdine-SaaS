const Loader = ({ label = "Loading...", size = "md", variant = "page", className = "" }) => {
  const sizeClasses = {
    sm: "h-5 w-5",
    md: "h-8 w-8",
    lg: "h-10 w-10",
  };

  const wrapperClasses = {
    page: "flex min-h-48 w-full items-center justify-center",
    section: "flex min-h-32 w-full items-center justify-center",
    inline: "inline-flex items-center gap-2",
  };

  return (
    <div className={`${wrapperClasses[variant] || wrapperClasses.page} ${variant === "inline" ? "flex-row" : "flex-col gap-3"} ${className}`} role="status" aria-live="polite">
      <div
        className={`${sizeClasses[size]} animate-spin rounded-full border-2 border-brand-600 border-t-transparent`}
        aria-hidden="true"
      />
      {label ? <p className={variant === "inline" ? "text-sm text-text-secondary" : "text-sm text-text-secondary"}>{label}</p> : null}
    </div>
  );
};

export default Loader;
