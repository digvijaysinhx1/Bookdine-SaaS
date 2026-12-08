import { createContext, useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as authService from "../services/authService.js";
import { isRestaurantRole } from "../constants/roles.js";
import { setAuthFailureHandler, setAuthTokenProvider } from "../utils/apiClient.js";
import { mapApiError } from "../utils/errorMapper.js";
import { decodeJwtPayload, isTokenExpired } from "../utils/jwt.js";
import { isRememberMeSessionExpired } from "../utils/sessionPolicy.js";
import { announceAuthLogout, subscribeToAuthLogout } from "../utils/authSessionSync.js";
import { getRecoveryClient, inspectRecoverySession } from "../services/passwordRecoveryService.js";
import {
  clearAuthSession,
  getStoredAuthSession,
  saveAuthSession,
  STORAGE_KEYS,
} from "../utils/tokenStorage.js";

export const AuthContext = createContext(null);

const dashboardUser = (user) => {
  if (!user) return user;
  const safeUser = { ...user };
  delete safeUser.tenant_id;
  delete safeUser.tenantId;
  return safeUser;
};

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [accessToken, setAccessToken] = useState(null);
  const [isInitializing, setIsInitializing] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [authError, setAuthError] = useState(null);
  const [recoveryActive, setRecoveryActive] = useState(() => window.localStorage.getItem("bookdine_password_recovery_active") === "true");
  const refreshInFlight = useRef(null);
  const sessionRevision = useRef(0);

  const clearSession = useCallback((message = null) => {
    sessionRevision.current += 1;
    clearAuthSession();
    setUser(null);
    setAccessToken(null);
    setAuthError(message);
  }, []);

  const refreshSession = useCallback(async (refreshToken, previousAccessToken) => {
    if (!refreshToken) throw new Error("Your session has expired. Please sign in again.");
    if (!refreshInFlight.current) {
      const revisionAtStart = sessionRevision.current;
      refreshInFlight.current = authService.refresh(refreshToken, previousAccessToken).then((data) => {
        if (revisionAtStart !== sessionRevision.current) throw new Error("The session has ended. Please sign in again.");
        const safeUser = dashboardUser(data.user);
        const storedSession = getStoredAuthSession();
        if (previousAccessToken && storedSession?.accessToken && storedSession.accessToken !== previousAccessToken && storedSession.accessToken !== data.access_token) {
          const latestUser = dashboardUser(storedSession.user);
          setUser(latestUser);
          setAccessToken(storedSession.accessToken);
          return storedSession.accessToken;
        }
        const rememberMe = storedSession?.rememberMe ?? false;
        saveAuthSession({ accessToken: data.access_token, refreshToken: data.refresh_token, user: safeUser, rememberMe });
        setUser(safeUser);
        setAccessToken(data.access_token);
        return data.access_token;
      }).finally(() => { refreshInFlight.current = null; });
    }
    return refreshInFlight.current;
  }, []);

  const restoreSession = useCallback(async () => {
    const session = getStoredAuthSession();

    if (!session) {
      setUser(null);
      setAccessToken(null);
      return false;
    }

    if (!isRestaurantRole(session.user?.role)) {
      clearSession("Your role is not allowed to access this application.");
      return false;
    }

    if (isRememberMeSessionExpired(session.accessToken, session.rememberMe)) {
      clearSession("Your persistent login has expired. Please sign in again.");
      return false;
    }

    const safeUser = dashboardUser(session.user);
    setUser(safeUser);
    setAccessToken(session.accessToken);
    if (isTokenExpired(session.accessToken)) {
      try { await refreshSession(session.refreshToken, session.accessToken); }
      catch { clearSession("Your session has expired. Please sign in again."); return false; }
    }
    return true;
  }, [clearSession, refreshSession]);

  useEffect(() => {
    let mounted = true;
    const restore = async () => {
      await restoreSession();
      if (window.location.pathname === "/reset-password") {
        try {
          const recovery = await inspectRecoverySession();
          if (mounted) setRecoveryActive(Boolean(recovery));
        } catch { if (mounted) setRecoveryActive(false); }
      }
      if (mounted) setIsInitializing(false);
    };
    restore();
    return () => { mounted = false; };
  }, [restoreSession]);

  useEffect(() => {
    if (window.location.pathname !== "/reset-password") return undefined;
    let subscription;
    let active = true;
    getRecoveryClient().then((client) => {
      if (!active) return;
      ({ data: { subscription } } = client.auth.onAuthStateChange((event) => {
        if (event === "PASSWORD_RECOVERY") {
          window.localStorage.setItem("bookdine_password_recovery_active", "true");
          setRecoveryActive(true);
        }
      }));
    }).catch(() => { /* Recovery remains unavailable until public Supabase settings are configured. */ });
    return () => { active = false; subscription?.unsubscribe(); };
  }, []);

  useEffect(() => {
    const syncRecoveryState = (event) => {
      if (event.key === "bookdine_password_recovery_active") setRecoveryActive(event.newValue === "true");
    };
    window.addEventListener("storage", syncRecoveryState);
    return () => window.removeEventListener("storage", syncRecoveryState);
  }, []);

  useEffect(() => subscribeToAuthLogout(() => clearSession()), [clearSession]);

  useEffect(() => {
    const sessionKeys = new Set(Object.values(STORAGE_KEYS));
    const handleStorageChange = (event) => {
      if (!sessionKeys.has(event.key)) return;
      const session = getStoredAuthSession();
      if (!session?.rememberMe) {
        if (!session) clearSession();
        return;
      }
      if (isRememberMeSessionExpired(session.accessToken, true)) {
        clearSession("Your persistent login has expired. Please sign in again.");
        return;
      }
      setUser(dashboardUser(session.user));
      setAccessToken(session.accessToken);
    };
    window.addEventListener("storage", handleStorageChange);
    return () => window.removeEventListener("storage", handleStorageChange);
  }, [clearSession]);

  useEffect(() => {
    setAuthFailureHandler((code) => {
      clearSession(
        code === "TOKEN_EXPIRED"
          ? "Your session has expired. Please sign in again."
          : "Your session is no longer valid. Please sign in again."
      );
    });

    return () => setAuthFailureHandler(null);
  }, [clearSession]);

  useEffect(() => {
    setAuthTokenProvider(async (requestToken) => {
      const session = getStoredAuthSession();
      if (requestToken !== accessToken) {
        const requestClaims = decodeJwtPayload(requestToken);
        if (requestClaims?.token_type !== "access" || String(requestClaims.sub) !== String(session?.user?.id)) return requestToken;
        if (session?.accessToken && session.accessToken !== requestToken) {
          if (isRememberMeSessionExpired(session.accessToken, session.rememberMe)) {
            clearSession("Your persistent login has expired. Please sign in again.");
            return null;
          }
          setUser(dashboardUser(session.user));
          setAccessToken(session.accessToken);
          return session.accessToken;
        }
        return requestToken;
      }
      const currentToken = session?.accessToken || accessToken;
      if (session?.accessToken && session.accessToken !== accessToken) {
        if (isRememberMeSessionExpired(session.accessToken, session.rememberMe)) {
          clearSession("Your persistent login has expired. Please sign in again.");
          return null;
        }
        setUser(dashboardUser(session.user));
        setAccessToken(session.accessToken);
        return session.accessToken;
      }
      if (isRememberMeSessionExpired(currentToken, session?.rememberMe)) {
        clearSession("Your persistent login has expired. Please sign in again.");
        return null;
      }
      if (!currentToken || !isTokenExpired(currentToken)) return currentToken;
      try { return await refreshSession(session?.refreshToken, session?.accessToken); }
      catch { clearSession("Your session has expired. Please sign in again."); return null; }
    });
    return () => setAuthTokenProvider(null);
  }, [accessToken, clearSession, refreshSession]);

  const login = useCallback(async ({ email, password, rememberMe = false }) => {
    setIsSubmitting(true);
    setAuthError(null);

    try {
      const data = await authService.login({ email, password, rememberMe });

      if (!isRestaurantRole(data.user?.role)) {
        throw new Error("Your role is not allowed to access this application.");
      }

      const safeUser = dashboardUser(data.user);
      saveAuthSession({
        accessToken: data.access_token,
        refreshToken: data.refresh_token,
        user: safeUser,
        rememberMe,
      });

      setUser(safeUser);
      setAccessToken(data.access_token);
      return data;
    } catch (error) {
      const message = mapApiError(error);
      setAuthError(message);
      throw error;
    } finally {
      setIsSubmitting(false);
    }
  }, []);

  const register = useCallback(async (details) => {
    setIsSubmitting(true);
    setAuthError(null);
    try {
      const data = await authService.register(details);
      if (!isRestaurantRole(data.user?.role)) throw new Error("Your role is not allowed to access this application.");
      const safeUser = dashboardUser(data.user);
      saveAuthSession({ accessToken: data.access_token, refreshToken: data.refresh_token, user: safeUser, rememberMe: false });
      setUser(safeUser); setAccessToken(data.access_token);
      return data;
    } catch (error) {
      const message = mapApiError(error); setAuthError(message); throw error;
    } finally { setIsSubmitting(false); }
  }, []);

  const logout = useCallback(async () => {
    setIsSubmitting(true);

    try {
      let tokenForLogout = accessToken;
      const session = getStoredAuthSession();
      if (tokenForLogout && isTokenExpired(tokenForLogout)) {
        try { tokenForLogout = await refreshSession(session?.refreshToken, session?.accessToken); }
        catch { tokenForLogout = null; }
      }
      await authService.logout(tokenForLogout, getStoredAuthSession()?.refreshToken);
    } finally {
      announceAuthLogout();
      clearSession();
      setIsSubmitting(false);
    }
  }, [accessToken, clearSession, refreshSession]);

  const clearAuthError = useCallback(() => setAuthError(null), []);

  const value = useMemo(
    () => ({
      user,
      accessToken,
      isAuthenticated: Boolean(user && accessToken),
      isInitializing,
      isSubmitting,
      authError,
      recoveryActive,
      setRecoveryActive,
      login,
      register,
      logout,
      clearAuthError,
    }),
    [
      user,
      accessToken,
      isInitializing,
      isSubmitting,
      authError,
      recoveryActive,
      login,
      register,
      logout,
      clearAuthError,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};
