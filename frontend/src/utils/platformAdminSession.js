export const PLATFORM_ADMIN_SESSION_KEYS = Object.freeze({
  accessToken: "bookdine_platform_admin_token",
  refreshToken: "bookdine_platform_admin_refresh_token",
  user: "bookdine_platform_admin_user",
});

export const getStoredPlatformAdminSession = () => {
  const keys = PLATFORM_ADMIN_SESSION_KEYS;
  let user = null;
  try { user = JSON.parse(localStorage.getItem(keys.user) || "null"); } catch { user = null; }
  return {
    access_token: localStorage.getItem(keys.accessToken),
    refresh_token: localStorage.getItem(keys.refreshToken),
    user,
  };
};

export const savePlatformAdminSession = ({ access_token, refresh_token, user }) => {
  const keys = PLATFORM_ADMIN_SESSION_KEYS;
  if (access_token) localStorage.setItem(keys.accessToken, access_token);
  if (refresh_token) localStorage.setItem(keys.refreshToken, refresh_token);
  if (user) localStorage.setItem(keys.user, JSON.stringify(user));
};

export const clearPlatformAdminSession = () => {
  for (const key of Object.values(PLATFORM_ADMIN_SESSION_KEYS)) localStorage.removeItem(key);
};
