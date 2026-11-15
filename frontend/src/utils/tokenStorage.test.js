import test from "node:test";
import assert from "node:assert/strict";
import { clearAuthSession, getStoredAuthSession, saveAuthSession, STORAGE_KEYS } from "./tokenStorage.js";

const memoryStorage = () => {
  const values = new Map();
  return {
    getItem: (key) => values.has(key) ? values.get(key) : null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: (key) => values.delete(key),
  };
};
const previousLocal = globalThis.localStorage;
const previousSession = globalThis.sessionStorage;
globalThis.localStorage = memoryStorage();
globalThis.sessionStorage = memoryStorage();

test("Remember Me on persists the session in local storage", () => {
  saveAuthSession({ accessToken: "access-1", refreshToken: "refresh-1", user: { id: "user-1" }, rememberMe: true });
  assert.equal(localStorage.getItem(STORAGE_KEYS.accessToken), "access-1");
  assert.equal(sessionStorage.getItem(STORAGE_KEYS.accessToken), null);
  assert.equal(getStoredAuthSession().rememberMe, true);
  saveAuthSession({ accessToken: "access-2", refreshToken: "refresh-2", user: { id: "user-1" }, rememberMe: true });
  assert.equal(getStoredAuthSession().accessToken, "access-2");
});

test("Remember Me off keeps the session tab-scoped instead of putting tokens in local storage", () => {
  clearAuthSession();
  saveAuthSession({ accessToken: "access-1", refreshToken: "refresh-1", user: { id: "user-1" }, rememberMe: false });
  assert.equal(localStorage.getItem(STORAGE_KEYS.accessToken), null);
  assert.equal(localStorage.getItem(STORAGE_KEYS.refreshToken), null);
  assert.equal(sessionStorage.getItem(STORAGE_KEYS.accessToken), "access-1");
  assert.equal(getStoredAuthSession().rememberMe, false);
});

test("logout clears persistent and tab-scoped credentials and session metadata", () => {
  saveAuthSession({ accessToken: "access-1", refreshToken: "refresh-1", user: { id: "user-1" }, rememberMe: true });
  clearAuthSession();
  assert.equal(getStoredAuthSession(), null);
  for (const key of [STORAGE_KEYS.accessToken, STORAGE_KEYS.refreshToken, STORAGE_KEYS.user]) {
    assert.equal(localStorage.getItem(key), null);
    assert.equal(sessionStorage.getItem(key), null);
  }
});

test.after(() => {
  if (previousLocal === undefined) delete globalThis.localStorage;
  else globalThis.localStorage = previousLocal;
  if (previousSession === undefined) delete globalThis.sessionStorage;
  else globalThis.sessionStorage = previousSession;
});
