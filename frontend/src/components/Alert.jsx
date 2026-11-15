const styles = {
  success: "border-green-200 bg-success-muted text-green-800",
  warning: "border-amber-200 bg-warning-muted text-amber-900",
  error: "border-red-200 bg-danger-muted text-red-800",
  info: "border-blue-200 bg-info-muted text-blue-900",
};
const Alert = ({ variant = "info", title, children, className = "", role, ...props }) => (
  <div className={`rounded-card border px-4 py-3 text-sm ${styles[variant] || styles.info} ${className}`} role={role || (variant === "error" ? "alert" : "status")} {...props}>
    {title ? <p className="font-medium">{title}</p> : null}
    {children ? <div className={title ? "mt-1" : ""}>{children}</div> : null}
  </div>
);
export default Alert;
