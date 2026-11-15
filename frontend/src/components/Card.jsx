import { createElement } from "react";

const Card = ({ title, description, actions, children, className = "", contentClassName = "", as = "section", ...props }) => {
  const heading = (title || description || actions) ? <header className="flex flex-col gap-3 border-b border-border px-5 py-4 sm:flex-row sm:items-start sm:justify-between">
    <div>{title ? <h2 className="text-base font-semibold text-text-primary">{title}</h2> : null}{description ? <p className="mt-1 text-sm text-text-secondary">{description}</p> : null}</div>
    {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
  </header> : null;
  return createElement(as, { className: `rounded-card border border-border bg-surface shadow-card ${className}`, ...props }, heading,
    <div className={contentClassName || "p-5"}>{children}</div>);
};
export default Card;
