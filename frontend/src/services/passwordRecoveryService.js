import { apiClient } from "../utils/apiClient.js";

const RECOVERY_STORAGE_KEY = "bookdine_password_recovery";
const RECOVERY_MARKER_KEY = "bookdine_password_recovery_active";

let recoveryClient;
let recoveryClientPromise;

export const getRecoveryClient = async () => {
  if (recoveryClient) return recoveryClient;
  const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
  const supabaseKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!supabaseUrl || !supabaseKey) throw new Error("Password recovery is not configured.");

  if (!recoveryClientPromise) {
    recoveryClientPromise = import("@supabase/supabase-js").then(({ createClient }) => {
      recoveryClient = createClient(supabaseUrl, supabaseKey, {
        auth: {
          autoRefreshToken: true,
          detectSessionInUrl: true,
          persistSession: true,
          storageKey: RECOVERY_STORAGE_KEY,
        },
      });
      return recoveryClient;
    }).catch((error) => { recoveryClientPromise = null; throw error; });
  }
  return recoveryClientPromise;
};

export const getPasswordResetRedirectUrl = () => {
  const configuredAppUrl = import.meta.env.VITE_APP_URL;
  let appUrl;
  if (configuredAppUrl) {
    try { appUrl = new URL(configuredAppUrl); }
    catch { throw new Error("Password recovery is not configured."); }
  } else if (["localhost", "127.0.0.1"].includes(window.location.hostname) && window.location.port === "5173") {
    appUrl = new URL(window.location.origin);
  } else {
    throw new Error("Password recovery is not configured.");
  }

  if (appUrl.protocol !== "https:" && appUrl.hostname !== "localhost" && appUrl.hostname !== "127.0.0.1") {
    throw new Error("Password recovery is not configured.");
  }
  return new URL("/reset-password", appUrl.origin).toString();
};

export const requestPasswordReset = async (email) => {
  const client = await getRecoveryClient();
  return client.auth.resetPasswordForEmail(email, { redirectTo: getPasswordResetRedirectUrl() });
};

export const inspectRecoverySession = async () => {
  const client = await getRecoveryClient();
  const { data: { session }, error } = await client.auth.getSession();
  if (error || !session?.access_token) return null;
  if (localStorage.getItem(RECOVERY_MARKER_KEY) !== "true") return null;
  const { data, error: userError } = await client.auth.getUser();
  return userError || !data?.user ? null : { session, user: data.user };
};

export const updateRecoveredPassword = async (password) => (await getRecoveryClient()).auth.updateUser({ password });

export const getRecoveredAccountLoginPath = async (accessToken) => {
  const response = await apiClient("/auth/password-reset-destination", {
    method: "POST",
    body: { access_token: accessToken },
    skipAuthFailure: true,
  });
  return response.data.login_path;
};

export const clearRecoverySession = async () => {
  localStorage.removeItem(RECOVERY_MARKER_KEY);
  if (!recoveryClientPromise) return;
  const client = await recoveryClientPromise;
  await client.auth.signOut({ scope: "local" });
};
