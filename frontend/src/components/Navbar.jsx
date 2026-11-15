import { useLocation } from "react-router-dom";
import { ROUTES } from "../constants/routes.js";
import { ROLE_LABELS } from "../constants/roles.js";
import { useAuth } from "../hooks/useAuth.js";
import NotificationBell from "./NotificationBell.jsx";

const PAGE_TITLES = {
  [ROUTES.dashboard]: "Dashboard",
  [ROUTES.reservations]: "Reservations",
  [ROUTES.tables]: "Tables",
  [ROUTES.analytics]: "Analytics",
  [ROUTES.settings]: "Settings",
  [ROUTES.staff]: "Staff",
  [ROUTES.auditLogs]: "Audit logs",
};

const Navbar = ({ onMenuClick, menuButtonRef, isSidebarOpen = false }) => {
  const { user, accessToken } = useAuth();
  const { pathname } = useLocation();
  const pageTitle = PAGE_TITLES[pathname] || "Bookdine";

  return (
    <header className="sticky top-0 z-30 border-b border-border bg-surface/95 backdrop-blur">
      <div className="flex min-h-16 items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
        <div className="flex min-w-0 items-center gap-3">
          <button ref={menuButtonRef} type="button" className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-control text-text-secondary hover:bg-surface-muted hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus lg:hidden"
            aria-label="Open navigation menu" aria-controls="restaurant-sidebar" aria-expanded={isSidebarOpen} onClick={onMenuClick}>
            <MenuIcon />
          </button>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-text-primary">{pageTitle}</p>
            <p className="hidden truncate text-xs text-text-secondary sm:block">Restaurant workspace</p>
          </div>
        </div>
        {user ? <div className="flex min-w-0 items-center gap-2 sm:gap-3">
          <div className="hidden min-w-0 text-right sm:block">
            <p className="max-w-52 truncate text-sm font-medium text-text-primary">{user.name}</p>
            <p className="max-w-52 truncate text-xs text-text-secondary">{user.email}</p>
          </div>
          <span className="shrink-0 rounded-full border border-brand-100 bg-brand-50 px-3 py-1.5 text-xs font-medium text-brand-700">{ROLE_LABELS[user.role] || user.role}</span>
          <NotificationBell token={accessToken} />
        </div> : null}
      </div>
    </header>
  );
};

const MenuIcon = () => <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M4 6h16M4 12h16M4 18h16" /></svg>;
export default Navbar;
