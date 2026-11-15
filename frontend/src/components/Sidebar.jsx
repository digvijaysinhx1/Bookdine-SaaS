import { useEffect, useRef } from "react";
import { NavLink } from "react-router-dom";
import { ROUTES } from "../constants/routes.js";
import { ROLE_LABELS } from "../constants/roles.js";
import Button from "./Button.jsx";
import { useAuth } from "../hooks/useAuth.js";

const FOCUSABLE =
  'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])';
const linkClasses = ({ isActive }) =>
  `group flex min-h-11 items-center gap-3 rounded-control px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus ${isActive ? "bg-brand-50 text-brand-700 ring-1 ring-inset ring-brand-100" : "text-text-secondary hover:bg-surface-muted hover:text-text-primary"}`;

const Sidebar = ({ isOpen, onClose, menuButtonRef }) => {
  const { logout, isSubmitting, user } = useAuth();
  const asideRef = useRef(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    const sidebar = asideRef.current;
    if (!sidebar) return undefined;
    const menuButton = menuButtonRef?.current;
    const media = window.matchMedia("(min-width: 1024px)");
    const syncInert = () => {
      sidebar.inert = !isOpen && !media.matches;
    };
    syncInert();
    media.addEventListener("change", syncInert);
    if (!isOpen || media.matches)
      return () => media.removeEventListener("change", syncInert);

    const previouslyFocused = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    requestAnimationFrame(() =>
      (sidebar.querySelector(FOCUSABLE) || sidebar).focus(),
    );
    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeRef.current?.();
        return;
      }
      if (event.key !== "Tab") return;
      const targets = [...sidebar.querySelectorAll(FOCUSABLE)];
      if (!targets.length) {
        event.preventDefault();
        sidebar.focus();
        return;
      }
      const first = targets[0];
      const last = targets[targets.length - 1];
      if (!sidebar.contains(document.activeElement)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      } else if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      media.removeEventListener("change", syncInert);
      document.body.style.overflow = previousOverflow;
      if (menuButton?.isConnected) menuButton.focus();
      else if (previouslyFocused?.isConnected) previouslyFocused.focus();
    };
  }, [isOpen, menuButtonRef]);

  const handleLogout = async () => {
    await logout();
    onClose?.();
  };
  const items =
    user?.role === "RESTAURANT_ADMIN"
      ? [...NAV_ITEMS, ...ADMIN_ITEMS]
      : NAV_ITEMS;

  return (
    <>
      {isOpen ? (
        <button
          type="button"
          className="fixed inset-0 z-40 bg-slate-950/45 backdrop-blur-[1px] lg:hidden"
          aria-label="Close navigation menu"
          onClick={onClose}
        />
      ) : null}
      <aside
        ref={asideRef}
        id="restaurant-sidebar"
        tabIndex={-1}
        aria-label="Restaurant navigation"
        className={`fixed inset-y-0 left-0 z-50 flex h-dvh w-[min(19rem,calc(100vw-2.5rem))] flex-col border-r border-border bg-surface shadow-elevated transition-transform duration-200 motion-reduce:transition-none lg:sticky lg:top-0 lg:h-screen lg:w-64 lg:shrink-0 lg:translate-x-0 lg:shadow-none ${isOpen ? "translate-x-0" : "-translate-x-full"}`}
      >
        <div className="flex min-h-20 items-center justify-between border-b border-border px-5">
          <div>
            <p className="text-lg font-semibold tracking-tight text-text-primary">
              Bookdine
            </p>
            <p className="text-xs text-text-secondary">Restaurant workspace</p>
          </div>
          <button
            type="button"
            className="inline-flex h-10 w-10 items-center justify-center rounded-control text-text-secondary hover:bg-surface-muted hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus lg:hidden"
            aria-label="Close navigation menu"
            onClick={onClose}
          >
            <CloseIcon />
          </button>
        </div>
        <nav
          className="flex-1 overflow-y-auto px-3 py-5"
          aria-label="Main navigation"
        >
          <p className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-[0.12em] text-text-secondary">
            Workspace
          </p>
          <div className="space-y-1">
            {items.map(({ to, label, icon: IconComponent, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={linkClasses}
                onClick={onClose}
              >
                {IconComponent()}
                {label}
              </NavLink>
            ))}
          </div>
        </nav>
        <div className="border-t border-border p-3">
          {user ? (
            <div className="mb-2 flex min-w-0 items-center gap-3 rounded-control bg-surface-muted px-3 py-3">
              <span
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-100 text-sm font-semibold text-brand-700"
                aria-hidden="true"
              >
                {String(user.name || user.email || "B")
                  .trim()
                  .charAt(0)
                  .toUpperCase()}
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-text-primary">
                  {user.name || "Team member"}
                </p>
                <p className="truncate text-xs text-text-secondary">
                  {ROLE_LABELS[user.role] || user.role}
                </p>
              </div>
            </div>
          ) : null}
          <Button
            variant="ghost"
            className="w-full justify-start"
            onClick={handleLogout}
            isLoading={isSubmitting}
          >
            <LogoutIcon />
            Sign out
          </Button>
        </div>
      </aside>
    </>
  );
};

const renderIcon = (children) => (
  <svg
    className="h-5 w-5 shrink-0"
    fill="none"
    viewBox="0 0 24 24"
    stroke="currentColor"
    aria-hidden="true"
  >
    {children}
  </svg>
);
const DashboardIcon = () =>
  renderIcon(
    <path
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={1.75}
      d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-4 0h4"
    />,
  );
const ReservationsIcon = () =>
  renderIcon(
    <path
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={1.75}
      d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"
    />,
  );
const TablesIcon = () =>
  renderIcon(
    <path
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={1.75}
      d="M4 6h16M4 10h16M4 14h16M4 18h16"
    />,
  );
const AnalyticsIcon = () =>
  renderIcon(
    <path
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={1.75}
      d="M4 19V5m0 14h17M8 15l3-4 3 2 5-7"
    />,
  );
const SettingsIcon = () =>
  renderIcon(
    <>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={1.75}
        d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z"
      />
      <circle cx="12" cy="12" r="3" strokeWidth={1.75} />
    </>,
  );
const StaffIcon = () =>
  renderIcon(
    <path
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={1.75}
      d="M16 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2m16 0v-2a4 4 0 00-3-3.87M14 3.13a4 4 0 010 7.75M14 7a4 4 0 11-8 0 4 4 0 018 0z"
    />,
  );
const AuditIcon = () => renderIcon(<><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M7 4h10a2 2 0 012 2v14H5V6a2 2 0 012-2z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M8 9h8M8 13h8M8 17h5" /></>);
const SubscriptionIcon = () => renderIcon(<><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M4 7h16M6 4h12a2 2 0 012 2v12a2 2 0 01-2 2H6a2 2 0 01-2-2V6a2 2 0 012-2z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M8 12h3m-3 4h8" /></>);
const LogoutIcon = () =>
  renderIcon(
    <path
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={1.75}
      d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a2 2 0 01-2 2H5a2 2 0 01-2-2V7a2 2 0 012-2h6a2 2 0 012 2v1"
    />,
  );
const CloseIcon = () =>
  renderIcon(
    <path
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={1.75}
      d="m6 6 12 12M18 6 6 18"
    />,
  );

const NAV_ITEMS = [
  { to: ROUTES.dashboard, label: "Dashboard", icon: DashboardIcon, end: true },
  { to: ROUTES.reservations, label: "Reservations", icon: ReservationsIcon },
  { to: ROUTES.tables, label: "Tables", icon: TablesIcon },
  { to: ROUTES.analytics, label: "Analytics", icon: AnalyticsIcon },
  { to: ROUTES.subscription, label: "Subscription", icon: SubscriptionIcon },
];
const ADMIN_ITEMS = [
  { to: ROUTES.settings, label: "Settings", icon: SettingsIcon },
  { to: ROUTES.staff, label: "Staff management", icon: StaffIcon },
  { to: ROUTES.auditLogs, label: "Audit logs", icon: AuditIcon },
];

export default Sidebar;
