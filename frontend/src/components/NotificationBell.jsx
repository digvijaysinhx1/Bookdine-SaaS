import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import Button from "./Button.jsx";
import EmptyState from "./EmptyState.jsx";
import ErrorState from "./ErrorState.jsx";
import Loader from "./Loader.jsx";
import { apiClient } from "../utils/apiClient.js";
import { platformAdminRequest } from "../services/platformAdminService.js";

const formatTimestamp = (value) => new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
const safeActionUrl = (value) => typeof value === "string" && value.startsWith("/") && !value.startsWith("//") ? value : null;

export default function NotificationBell({ mode = "restaurant", token }) {
  const endpoint = "/notifications";
  const callApi = useCallback((path, options = {}) => mode === "admin"
    ? platformAdminRequest(path, token, options)
    : apiClient(path, { ...options, token }), [mode, token]);
  const [isOpen, setIsOpen] = useState(false);
  const [items, setItems] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const rootRef = useRef(null);
  const load = useCallback(async (showLoading = false) => {
    if (showLoading) { setLoading(true); setError(""); }
    try {
      const response = await callApi(endpoint);
      setItems(response.data?.items || []);
      setUnreadCount(response.data?.unread_count || 0);
      setError("");
    } catch (exception) { setError(exception.message || "Notifications could not be loaded"); }
    finally { setLoading(false); }
  }, [callApi, endpoint]);

  useEffect(() => { load(true); const timer = window.setInterval(() => load(false), 60000); return () => window.clearInterval(timer); }, [load]);
  useEffect(() => {
    if (!isOpen) return undefined;
    const close = (event) => { if (event.key === "Escape") setIsOpen(false); if (event.type === "pointerdown" && !rootRef.current?.contains(event.target)) setIsOpen(false); };
    document.addEventListener("keydown", close); document.addEventListener("pointerdown", close);
    return () => { document.removeEventListener("keydown", close); document.removeEventListener("pointerdown", close); };
  }, [isOpen]);

  const markRead = async (id) => {
    try { await callApi(`${endpoint}/${encodeURIComponent(id)}/read`, { method: "POST" }); await load(); }
    catch (exception) { setError(exception.message || "Notification could not be marked as read"); }
  };
  const markAll = async () => {
    try { await callApi(`${endpoint}/read-all`, { method: "POST" }); await load(); }
    catch (exception) { setError(exception.message || "Notifications could not be marked as read"); }
  };

  return <div ref={rootRef} className="relative">
    <button type="button" aria-label={`Notifications${unreadCount ? `, ${unreadCount} unread` : ""}`} aria-expanded={isOpen} aria-controls={`${mode}-notification-panel`} onClick={() => setIsOpen((open) => !open)} className="relative inline-flex h-11 w-11 items-center justify-center rounded-control text-text-secondary hover:bg-surface-muted hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus">
      <BellIcon />
      {unreadCount > 0 ? <span aria-hidden="true" className="absolute right-0.5 top-0.5 inline-flex min-w-5 items-center justify-center rounded-full bg-danger px-1 text-[10px] font-semibold leading-5 text-white">{unreadCount > 99 ? "99+" : unreadCount}</span> : null}
    </button>
    {isOpen ? <section id={`${mode}-notification-panel`} aria-label="Notifications" className="absolute right-0 z-50 mt-2 flex max-h-[min(75vh,36rem)] w-[min(24rem,calc(100vw-1.5rem))] flex-col overflow-hidden rounded-card border border-border bg-surface shadow-elevated">
      <header className="flex items-center justify-between gap-3 border-b border-border px-4 py-3"><div><h2 className="text-sm font-semibold text-text-primary">Notifications</h2><p className="text-xs text-text-secondary">{unreadCount} unread</p></div><Button variant="ghost" size="sm" disabled={!unreadCount} onClick={markAll}>Mark all read</Button></header>
      <div className="overflow-y-auto p-2" aria-live="polite">
        {loading ? <Loader variant="section" label="Loading notifications…" /> : error ? <ErrorState title="Notifications could not be loaded" description={error} onRetry={() => load(true)} /> : items.length === 0 ? <EmptyState title="You’re all caught up" description="New notifications will appear here." className="border-0 bg-transparent" /> : <ul className="space-y-1">{items.map((item) => {
          const url = safeActionUrl(item.action_url);
          const content = <><span className="flex items-start justify-between gap-2"><span className="text-sm font-semibold text-text-primary">{item.title}</span>{!item.is_read ? <span aria-label="Unread" className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-brand-600" /> : null}</span><span className="mt-1 block text-sm text-text-secondary">{item.message}</span><time className="mt-2 block text-xs text-text-secondary" dateTime={item.created_at}>{formatTimestamp(item.created_at)}</time></>;
          return <li key={item.id}><div className={`rounded-control px-3 py-3 ${item.is_read ? "hover:bg-surface-muted" : "bg-brand-50/70"}`}>
            {url ? <Link to={url} onClick={() => { if (!item.is_read) markRead(item.id); setIsOpen(false); }} className="block rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus">{content}</Link> : <button type="button" className="block w-full rounded text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus" onClick={() => !item.is_read && markRead(item.id)}>{content}</button>}
            {!item.is_read && !url ? <button type="button" onClick={() => markRead(item.id)} className="mt-2 min-h-8 text-xs font-medium text-brand-800 underline underline-offset-2">Mark as read</button> : null}
          </div></li>;
        })}</ul>}
      </div>
    </section> : null}
  </div>;
}

const BellIcon = () => <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M15 17h5l-1.4-1.4A2 2 0 0118 14.2V11a6 6 0 00-4-5.7V4a2 2 0 00-4 0v1.3A6 6 0 006 11v3.2a2 2 0 01-.6 1.4L4 17h5m6 0a3 3 0 11-6 0m6 0H9" /></svg>;
