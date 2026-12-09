/**
 * Lockdown Mode's rules, as data: the store key, and what counts as leaving
 * the machine.
 *
 * Lockdown Mode is the one switch under which Cartcut makes no connection to
 * the internet, runs no extension and offers no cloud content. The flag lives
 * in main (`lockdown.ts`); this file only answers questions about URLs, so it
 * has no imports and the renderer can read the same answers.
 *
 * Loopback is not the internet. A speech server the user runs on
 * `127.0.0.1:8000` stays reachable, and so does anything else on this
 * machine. Everything else with a network scheme is refused.
 */

export const LOCKDOWN_STORE_KEY = "lockdown_mode";

/**
 * On every read of the stored value. Only `true` means on: the store is a
 * JSON file anyone can edit, and a value nobody can account for must not
 * quietly turn a security switch either way it was not set. Absent is off.
 */
export function normalizeLockdown(value: unknown): boolean {
  return value === true;
}

/** Schemes that reach a host over the network. */
const NETWORK_SCHEMES = new Set(["http:", "https:", "ws:", "wss:", "ftp:"]);

/**
 * A host on this machine, by exact name.
 *
 * The URL parser has already normalised the address, so `127.1` and
 * `0x7f000001` arrive here as `127.0.0.1`. `localhost.evil.com` and
 * `127.0.0.1.evil.com` are names a resolver anywhere can answer, so a prefix
 * match would let them out; `0.0.0.0` is "every interface", not this one.
 */
export function isLoopbackHost(hostname: string): boolean {
  if (hostname === "localhost" || hostname === "[::1]") {
    return true;
  }
  return /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(hostname);
}

/**
 * Whether Lockdown Mode refuses a request to this URL.
 *
 * True for a network scheme aimed anywhere but loopback, and for anything
 * that does not parse: a URL nobody can read is not one anybody can vouch for.
 * False for `file:`, `data:`, `blob:`, `cartcut-ext:` and every other scheme
 * that never leaves the process.
 */
export function blockedInLockdown(raw: string): boolean {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return true;
  }
  if (!NETWORK_SCHEMES.has(url.protocol)) {
    return false;
  }
  return !isLoopbackHost(url.hostname);
}

/**
 * Whether `shell.openExternal` may open this while Lockdown Mode is on.
 *
 * Only what stays on this machine: a file, and the System Settings pane the
 * recorder sends the user to for screen recording permission. A web link
 * opens a browser that goes online on the app's behalf, and `mailto:` can
 * send, so both are refused.
 */
export function externalOpenAllowedInLockdown(raw: unknown): boolean {
  if (typeof raw !== "string") {
    return false;
  }
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  return url.protocol === "file:" || url.protocol === "x-apple.systempreferences:";
}

/**
 * Keys the renderer's generic `store:set` and `store:delete` must refuse.
 *
 * The flag has its own IPC so that main changes it and acts on the change in
 * one step. Written behind main's back through the passthrough, the file
 * would say one thing and every gate in memory another until the next launch.
 * A key that is not a string is refused too, because electron-store reads an
 * object as several keys at once.
 */
export function isProtectedStoreKey(key: unknown): boolean {
  if (typeof key !== "string") {
    return true;
  }
  return key === LOCKDOWN_STORE_KEY || key.startsWith(LOCKDOWN_STORE_KEY + ".");
}
