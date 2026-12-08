import { useEffect, useRef, useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
import Button from "../../../components/Button.jsx";
import NotificationBell from "../../../components/NotificationBell.jsx";

const NAV_ITEMS = [
  ["Overview", "/platform-admin", true],
  ["Restaurants", "/platform-admin/restaurants"],
  ["Users", "/platform-admin/users"],
  ["Reservations", "/platform-admin/reservations"],
  ["Activity", "/platform-admin/activity"],
  ["Audit logs", "/platform-admin/audit-logs"],
  ["Subscriptions", "/platform-admin/subscriptions"],
  ["Billing", "/platform-admin/billing"],
  ["Plans", "/platform-admin/plans"],
];
const TITLES = {
  "/platform-admin": "Overview",
  "/platform-admin/restaurants": "Restaurants",
  "/platform-admin/users": "Users",
  "/platform-admin/reservations": "Reservations",
  "/platform-admin/activity": "Activity",
  "/platform-admin/audit-logs": "Audit logs",
  "/platform-admin/subscriptions": "Subscription management",
  "/platform-admin/billing": "Financial management",
  "/platform-admin/plans": "Plan management",
};
const FOCUSABLE = 'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])';
const navClasses = ({ isActive }) => `flex min-h-11 items-center gap-3 rounded-control px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus ${isActive ? "bg-brand-50 text-brand-800 ring-1 ring-inset ring-brand-100" : "text-text-secondary hover:bg-surface-muted hover:text-text-primary"}`;

const AdminLayout = ({ user, onLogout, children }) => {
  const { pathname } = useLocation();
  const title = pathname.startsWith("/platform-admin/restaurants/") ? "Restaurant details" : pathname.startsWith("/platform-admin/subscriptions/") ? "Restaurant subscription" : TITLES[pathname] || "Platform administration";
  const [isOpen, setIsOpen] = useState(false);
  const sidebarRef = useRef(null);
  const menuRef = useRef(null);
  const closeHandler = useRef(() => setIsOpen(false));
  closeHandler.current = () => setIsOpen(false);

  useEffect(() => {
    const sidebar = sidebarRef.current;
    if (!sidebar) return undefined;
    const menuButton = menuRef.current;
    const media = window.matchMedia("(min-width: 1024px)");
    const updateInert = () => { sidebar.inert = !isOpen && !media.matches; };
    updateInert();
    media.addEventListener("change", updateInert);
    if (!isOpen || media.matches) return () => media.removeEventListener("change", updateInert);
    const previousFocus = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    requestAnimationFrame(() => sidebar.querySelector(FOCUSABLE)?.focus());
    const keydown = (event) => {
      if (event.key === "Escape") { event.preventDefault(); closeHandler.current(); return; }
      if (event.key !== "Tab") return;
      const controls = [...sidebar.querySelectorAll(FOCUSABLE)];
      if (!controls.length) { event.preventDefault(); sidebar.focus(); return; }
      const first = controls[0]; const last = controls[controls.length - 1];
      if (!sidebar.contains(document.activeElement)) { event.preventDefault(); (event.shiftKey ? last : first).focus(); }
      else if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", keydown);
    return () => {
      document.removeEventListener("keydown", keydown); media.removeEventListener("change", updateInert); document.body.style.overflow = previousOverflow;
      if (menuButton?.isConnected) menuButton.focus(); else if (previousFocus?.isConnected) previousFocus.focus();
    };
  }, [isOpen]);

  return <div className="flex min-h-screen overflow-x-clip bg-background">
    {isOpen ? <button type="button" className="fixed inset-0 z-40 bg-slate-950/45 backdrop-blur-[1px] lg:hidden" aria-label="Close platform navigation" onClick={() => setIsOpen(false)} /> : null}
    <aside ref={sidebarRef} id="platform-admin-sidebar" tabIndex={-1} aria-label="Platform administration navigation" role={isOpen ? "dialog" : undefined} aria-modal={isOpen ? "true" : undefined}
      className={`fixed inset-y-0 left-0 z-50 flex h-dvh w-[min(19rem,calc(100vw-2.5rem))] flex-col border-r border-border bg-surface shadow-elevated transition-transform duration-200 motion-reduce:transition-none lg:sticky lg:top-0 lg:h-screen lg:w-64 lg:shrink-0 lg:translate-x-0 lg:shadow-none ${isOpen ? "translate-x-0" : "-translate-x-full"}`}>
      <div className="flex min-h-20 items-center justify-between border-b border-border px-5"><div><p className="text-lg font-semibold tracking-tight">Bookdine</p><p className="text-xs font-medium text-brand-800">Platform administration</p></div><button type="button" className="inline-flex h-10 w-10 items-center justify-center rounded-control text-text-secondary hover:bg-surface-muted lg:hidden" aria-label="Close navigation" onClick={() => setIsOpen(false)}>×</button></div>
      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-5" aria-label="Admin sections">
        {NAV_ITEMS.map(([label, path, end]) => <NavLink key={path} to={path} end={end} className={navClasses} onClick={() => setIsOpen(false)}><span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-surface-muted text-xs font-semibold text-text-secondary" aria-hidden="true">{label.slice(0, 1)}</span>{label}</NavLink>)}
      </nav>
      <div className="border-t border-border p-3"><div className="mb-2 min-w-0 rounded-control bg-surface-muted px-3 py-3"><p className="truncate text-sm font-medium text-text-primary">{user?.name || "Platform administrator"}</p><p className="truncate text-xs text-text-secondary">{user?.email || "Administrator account"}</p></div><p className="px-3 text-xs text-text-secondary">Platform-wide access</p></div>
    </aside>
    <div className="flex min-h-screen min-w-0 flex-1 flex-col">
      <header className="sticky top-0 z-30 border-b border-border bg-surface/95 backdrop-blur">
        <div className="flex min-h-16 items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3"><button ref={menuRef} type="button" className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-control text-text-secondary hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus lg:hidden" aria-label="Open platform navigation" aria-controls="platform-admin-sidebar" aria-expanded={isOpen} onClick={() => setIsOpen(true)}><MenuIcon /></button><div className="min-w-0"><p className="truncate text-sm font-semibold text-text-primary">{title}</p><p className="hidden text-xs text-text-secondary sm:block">Bookdine platform administration</p></div></div>
          <div className="flex shrink-0 items-center gap-2 sm:gap-4"><span className="hidden max-w-52 truncate text-sm text-text-secondary md:block">{user?.email || "Platform administrator"}</span><NotificationBell mode="admin" token={localStorage.getItem("bookdine_platform_admin_token")} /><Button variant="ghost" size="sm" onClick={onLogout}>Sign out</Button></div>
        </div>
      </header>
      <main id="platform-admin-content" className="min-w-0 flex-1 px-4 py-5 sm:px-6 sm:py-6 lg:px-8"><div className="mx-auto w-full max-w-7xl">{children}</div></main>
    </div>
  </div>;
};

const MenuIcon = () => <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M4 6h16M4 12h16M4 18h16" /></svg>;
export default AdminLayout;
