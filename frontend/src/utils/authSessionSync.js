const LOGOUT_STORAGE_KEY = "bookdine_auth_logout_signal";
const LOGOUT_CHANNEL_NAME = "bookdine_auth_session";
let channel;

const getChannel = () => {
  if (typeof BroadcastChannel === "undefined") return null;
  if (!channel) channel = new BroadcastChannel(LOGOUT_CHANNEL_NAME);
  return channel;
};

export const announceAuthLogout = () => {
  const currentChannel = getChannel();
  if (currentChannel) currentChannel.postMessage({ type: "logout" });
  else {
    localStorage.setItem(LOGOUT_STORAGE_KEY, String(Date.now()));
    localStorage.removeItem(LOGOUT_STORAGE_KEY);
  }
};

export const subscribeToAuthLogout = (listener) => {
  const currentChannel = getChannel();
  const onMessage = (event) => { if (event.data?.type === "logout") listener(); };
  const onStorage = (event) => { if (event.key === LOGOUT_STORAGE_KEY) listener(); };
  if (currentChannel) currentChannel.addEventListener("message", onMessage);
  if (typeof window !== "undefined") window.addEventListener("storage", onStorage);
  return () => {
    currentChannel?.removeEventListener("message", onMessage);
    if (typeof window !== "undefined") window.removeEventListener("storage", onStorage);
  };
};
