const PageHeader = ({ title, description, action, secondaryActions, className = "" }) => (
  <header className={`page-heading ${className}`}>
    <div className="min-w-0">
      {title ? <h1 className="page-title">{title}</h1> : null}
      {description ? <p className="mt-1 max-w-3xl text-sm text-text-secondary">{description}</p> : null}
    </div>
    {(action || secondaryActions) ? <div className="flex flex-wrap items-center gap-2">{secondaryActions}{action}</div> : null}
  </header>
);
export default PageHeader;
