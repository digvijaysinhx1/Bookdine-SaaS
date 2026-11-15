import test from "node:test";
import assert from "node:assert/strict";
import { announceAuthLogout, subscribeToAuthLogout } from "./authSessionSync.js";

test("logout notification reaches other tabs through the shared browser channel", (t) => {
  const previousChannel = globalThis.BroadcastChannel;
  const channels = new Set();
  globalThis.BroadcastChannel = class MockBroadcastChannel {
    constructor() { this.listeners = new Set(); channels.add(this); }
    addEventListener(type, listener) { if (type === "message") this.listeners.add(listener); }
    removeEventListener(type, listener) { if (type === "message") this.listeners.delete(listener); }
    postMessage(data) { for (const target of channels) if (target !== this) for (const listener of target.listeners) listener({ data }); }
  };
  t.after(() => { globalThis.BroadcastChannel = previousChannel; });
  let receivedLogout = 0;
  let peerReceivedLogout = 0;
  const stop = subscribeToAuthLogout(() => { receivedLogout += 1; });
  const peerTab = new globalThis.BroadcastChannel("bookdine_auth_session");
  peerTab.addEventListener("message", (event) => { if (event.data?.type === "logout") peerReceivedLogout += 1; });
  announceAuthLogout();
  assert.equal(peerReceivedLogout, 1);
  peerTab.postMessage({ type: "logout" });
  assert.equal(receivedLogout, 1);
  stop();
});
