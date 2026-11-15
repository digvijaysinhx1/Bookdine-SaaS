const Button = ({
  children,
  type = "button",
  variant = "primary",
  size = "md",
  isLoading = false,
  disabled = false,
  startIcon,
  endIcon,
  className = "",
  ...props
}) => {
  const baseClasses =
    "relative inline-flex min-h-10 items-center justify-center gap-2 rounded-control font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60";

  const variants = {
    primary: "bg-brand-600 text-white hover:bg-brand-700",
    secondary:
      "border border-border bg-surface text-text-primary hover:bg-surface-muted",
    outline:
      "border border-border bg-transparent text-text-primary hover:bg-surface-muted",
    ghost: "text-text-secondary hover:bg-surface-muted hover:text-text-primary",
    danger: "bg-danger text-white hover:bg-red-600",
    success: "bg-success text-white hover:bg-brand-700",
  };

  const sizes = {
    sm: "min-h-9 px-3 py-1.5 text-sm",
    md: "px-4 py-2 text-sm",
    lg: "min-h-12 px-5 py-3 text-base",
  };

  return (
    <button
      type={type}
      disabled={disabled || isLoading}
      aria-busy={isLoading || undefined}
      className={`${baseClasses} ${variants[variant]} ${sizes[size]} ${className}`}
      {...props}
    >
      {startIcon ? <span className={`inline-flex shrink-0 items-center ${isLoading ? "invisible" : ""}`} aria-hidden="true">{startIcon}</span> : null}
      <span className={`inline-flex items-center gap-2 ${isLoading ? "invisible" : ""}`}>
        {children}
      </span>
      {isLoading ? <span className="absolute left-1/2 top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden="true" /> : null}
      {endIcon ? <span className={`inline-flex shrink-0 items-center ${isLoading ? "invisible" : ""}`} aria-hidden="true">{endIcon}</span> : null}
    </button>
  );
};

export default Button;
