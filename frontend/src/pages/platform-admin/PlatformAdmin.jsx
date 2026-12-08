import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import AdminLogin from "./components/AdminLogin.jsx";
import AdminLayout from "./components/AdminLayout.jsx";
import AdminOverview from "./components/AdminOverview.jsx";
import AdminDataPage from "./components/AdminDataPage.jsx";
import AdminRestaurantDetail from "./components/AdminRestaurantDetail.jsx";
import AdminActivityPage from "./components/AdminActivityPage.jsx";
import AdminAuditLogs from "./components/AdminAuditLogs.jsx";
import AdminSubscriptions from "./components/AdminSubscriptions.jsx";
import AdminPlans from "./components/AdminPlans.jsx";
import Loader from "../../components/Loader.jsx";
import { isTokenExpired } from "../../utils/jwt.js";
import { clearPlatformAdminSession, getStoredPlatformAdminSession, PLATFORM_ADMIN_SESSION_KEYS, savePlatformAdminSession } from "../../utils/platformAdminSession.js";
import { loginPlatformAdmin, logoutPlatformAdmin, platformAdminRequest, refreshPlatformAdmin, setPlatformAdminAuthFailureHandler, setPlatformAdminRefreshHandler } from "../../services/platformAdminService.js";
import { useAuth } from "../../hooks/useAuth.js";

const { accessToken: TOKEN_KEY, refreshToken: REFRESH_KEY, user: USER_KEY } = PLATFORM_ADMIN_SESSION_KEYS;
const AdminBilling = lazy(() => import("./components/AdminBilling.jsx"));

export default function PlatformAdmin() {
  const [token, setToken] = useState(() => getStoredPlatformAdminSession().access_token);
  const [user, setUser] = useState(() => getStoredPlatformAdminSession().user);
  const [isInitializing, setIsInitializing] = useState(true);
  const refreshInFlight = useRef(null);
  const navigate = useNavigate();
  const location = useLocation();
  const { recoveryActive } = useAuth();

  const refreshSession = useCallback(async (failedToken) => {
    const currentToken = getStoredPlatformAdminSession().access_token;
    if (currentToken && currentToken !== failedToken && !isTokenExpired(currentToken)) return currentToken;
    if (refreshInFlight.current) return refreshInFlight.current;
    const refreshToken = getStoredPlatformAdminSession().refresh_token;
    const accessToken = currentToken || failedToken;
    if (!refreshToken || !accessToken) throw new Error("The administrator session has expired. Please sign in again.");
    refreshInFlight.current = refreshPlatformAdmin({ refresh_token: refreshToken, access_token: accessToken }).then(({ data }) => {
      savePlatformAdminSession(data);
      setToken(data.access_token);
      setUser(data.user || getStoredPlatformAdminSession().user);
      return data.access_token;
    }).finally(() => { refreshInFlight.current = null; });
    return refreshInFlight.current;
  }, []);

  const clearSession = useCallback(() => {
    clearPlatformAdminSession(); setToken(null); setUser(null); navigate("/platform-admin/login", { replace: true });
  }, [navigate]);

  useEffect(() => {
    setPlatformAdminRefreshHandler(async (failedToken) => {
      try { return await refreshSession(failedToken); }
      catch { clearSession(); return null; }
    });
    setPlatformAdminAuthFailureHandler(() => clearSession());
    return () => { setPlatformAdminRefreshHandler(null); setPlatformAdminAuthFailureHandler(null); };
  }, [clearSession, refreshSession]);

  useEffect(() => {
    let mounted = true;
    const restore = async () => {
      const session = getStoredPlatformAdminSession();
      const accessToken = session.access_token;
      const refreshToken = session.refresh_token;
      if (!accessToken || !refreshToken) { clearPlatformAdminSession(); if (mounted) { setToken(null); setUser(null); } return; }
      let restoredToken = accessToken;
      try {
        if (isTokenExpired(restoredToken)) restoredToken = await refreshSession(restoredToken);
        const response = await platformAdminRequest("/session", restoredToken);
        if (!mounted) return;
        setToken(restoredToken); setUser(response.data); localStorage.setItem(USER_KEY, JSON.stringify(response.data));
      } catch {
        clearPlatformAdminSession();
        if (mounted) { setToken(null); setUser(null); }
      }
    };
    restore().finally(() => { if (mounted) setIsInitializing(false); });
    return () => { mounted = false; };
  }, [refreshSession]);

  useEffect(() => {
    const onStorage = (event) => {
      if (![TOKEN_KEY, REFRESH_KEY, USER_KEY].includes(event.key)) return;
      const nextToken = localStorage.getItem(TOKEN_KEY);
      if (!nextToken) { setToken(null); setUser(null); navigate("/platform-admin/login", { replace: true }); return; }
      setToken(nextToken); setUser(getStoredPlatformAdminSession().user);
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [navigate]);

  const login = async (email, password) => {
    const response = await loginPlatformAdmin({ email, password });
    savePlatformAdminSession(response.data); setToken(response.data.access_token); setUser(response.data.user || null);
    navigate("/platform-admin", { replace: true });
  };
  const logout = async () => {
    const refreshToken = getStoredPlatformAdminSession().refresh_token;
    try { await logoutPlatformAdmin(refreshToken); } catch { /* Local sign out still clears the privileged browser session. */ }
    clearPlatformAdminSession(); setToken(null); setUser(null); navigate("/platform-admin/login", { replace: true });
  };

  if (location.pathname === "/platform-admin/login" && location.state?.passwordResetCompleted) return <AdminLogin onLogin={login} />;
  if (isInitializing) return <div className="flex min-h-screen items-center justify-center"><Loader label="Checking administrator session…" /></div>;
  if (recoveryActive) return <Navigate to="/reset-password" replace />;
  if (!token) return <Routes><Route path="login" element={<AdminLogin onLogin={login} />} /><Route path="*" element={<Navigate to="/platform-admin/login" replace />} /></Routes>;
  return <AdminLayout user={user} onLogout={logout}>
    <Routes>
      <Route index element={<AdminOverview token={token} />} />
      <Route path="restaurants" element={<AdminDataPage token={token} kind="restaurants" />} />
      <Route path="restaurants/:slug" element={<AdminRestaurantDetail token={token} />} />
      <Route path="users" element={<AdminDataPage token={token} kind="users" />} />
      <Route path="reservations" element={<AdminDataPage token={token} kind="reservations" />} />
      <Route path="subscriptions" element={<AdminSubscriptions token={token} />} />
      <Route path="subscriptions/:slug" element={<AdminSubscriptions token={token} />} />
      <Route path="billing" element={<Suspense fallback={<Loader label="Loading billing reports…" />}><AdminBilling token={token} /></Suspense>} />
      <Route path="plans" element={<AdminPlans token={token} />} />
      <Route path="activity" element={<AdminActivityPage token={token} />} />
      <Route path="audit-logs" element={<AdminAuditLogs token={token} />} />
      <Route path="*" element={<Navigate to="/platform-admin" replace />} />
    </Routes>
  </AdminLayout>;
}
