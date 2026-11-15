export const STORAGE_KEYS = Object.freeze({
  accessToken: "bookdine_access_token",
  refreshToken: "bookdine_refresh_token",
  user: "bookdine_user",
  rememberMe: "bookdine_remember_me",
});

const getStorage = (rememberMe) =>
  rememberMe ? localStorage : sessionStorage;

export const getRememberMePreference = () =>
  localStorage.getItem(STORAGE_KEYS.rememberMe) === "true";

export const setRememberMePreference = (rememberMe) => {
  if (rememberMe) {
    localStorage.setItem(STORAGE_KEYS.rememberMe, "true");
  } else {
    localStorage.removeItem(STORAGE_KEYS.rememberMe);
  }
};

export const saveAuthSession = ({ accessToken, refreshToken, user, rememberMe }) => {
  const storage = getStorage(rememberMe);
  const otherStorage = rememberMe ? sessionStorage : localStorage;

  otherStorage.removeItem(STORAGE_KEYS.accessToken);
  otherStorage.removeItem(STORAGE_KEYS.user);
  otherStorage.removeItem(STORAGE_KEYS.refreshToken);

  storage.setItem(STORAGE_KEYS.accessToken, accessToken);
  if (refreshToken) storage.setItem(STORAGE_KEYS.refreshToken, refreshToken);
  else storage.removeItem(STORAGE_KEYS.refreshToken);
  storage.setItem(STORAGE_KEYS.user, JSON.stringify(user));
  setRememberMePreference(rememberMe);
};

export const getStoredAuthSession = () => {
  const rememberMe = getRememberMePreference();
  const primaryStorage = getStorage(rememberMe);
  const fallbackStorage = rememberMe ? sessionStorage : localStorage;

  let accessToken = primaryStorage.getItem(STORAGE_KEYS.accessToken);
  let userRaw = primaryStorage.getItem(STORAGE_KEYS.user);
  let refreshToken = primaryStorage.getItem(STORAGE_KEYS.refreshToken);

  if (!accessToken) {
    accessToken = fallbackStorage.getItem(STORAGE_KEYS.accessToken);
    userRaw = fallbackStorage.getItem(STORAGE_KEYS.user);
    refreshToken = fallbackStorage.getItem(STORAGE_KEYS.refreshToken);
  }

  if (!accessToken || !userRaw) {
    return null;
  }

  try {
    return {
      accessToken,
      refreshToken,
      user: JSON.parse(userRaw),
      rememberMe,
    };
  } catch {
    clearAuthSession();
    return null;
  }
};

export const clearAuthSession = () => {
  for (const storage of [localStorage, sessionStorage]) {
    storage.removeItem(STORAGE_KEYS.accessToken);
    storage.removeItem(STORAGE_KEYS.refreshToken);
    storage.removeItem(STORAGE_KEYS.user);
  }
  localStorage.removeItem(STORAGE_KEYS.rememberMe);
};
