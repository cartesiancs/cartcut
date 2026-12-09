/**
 * Lockdown Mode's backstop: every Chromium session refuses a request that
 * would leave the machine while the mode is on.
 *
 * A backstop, not the gate. It sees what goes through a session's network
 * stack: every window's own loads (a project's `https:` media path, the
 * credit page's remote logo, a cloud thumbnail), `net.fetch` and
 * `net.request` in main, and electron-updater on its own partition. It does
 * not see `axios` or Node's `https` (OpenAI, the speech server), the
 * extension host (a Node process), or the speech sidecar's model download.
 * Each of those has an explicit `isLockdown()` check where it starts, and a
 * new path that leaves the machine needs one too.
 *
 * Installed once on every session and left in place; the listener reads the
 * flag on each request, so switching the mode needs nothing re-installed.
 * `onBeforeRequest` holds one listener per session and a second call replaces
 * the first, so nothing else in the app may register one.
 */

import { app, session, type Session } from "electron";
import log from "electron-log";

import { isLockdown } from "./lockdown";
import { blockedInLockdown } from "./lockdownPolicy";

const NETWORK_URLS = ["http://*/*", "https://*/*", "ws://*/*", "wss://*/*"];

/**
 * Chromium's own Hunspell dictionary server, which is what Electron uses
 * until told otherwise. Restored when the mode goes off.
 */
const DEFAULT_DICTIONARY_URL = "https://redirector.gvt1.com/edgedl/chrome/dict/";
/** The discard port on loopback: a download aimed here fails at once and stays on the machine. */
const BLOCKED_DICTIONARY_URL = "http://127.0.0.1:9/";

const guarded = new Set<Session>();
/** Each refused host is logged once, or a page retrying an image fills the log. */
const reported = new Set<string>();

function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url.slice(0, 80);
  }
}

function setDictionaryUrl(target: Session, allowed: boolean): void {
  // macOS checks spelling with the system's own dictionaries and downloads
  // nothing; the setter is a no-op there and logs a warning.
  if (process.platform === "darwin") {
    return;
  }
  try {
    target.setSpellCheckerDictionaryDownloadURL(allowed ? DEFAULT_DICTIONARY_URL : BLOCKED_DICTIONARY_URL);
  } catch (error) {
    log.warn("[lockdown] could not set the dictionary URL:", error);
  }
}

function guard(target: Session): void {
  if (guarded.has(target)) {
    return;
  }
  guarded.add(target);
  target.webRequest.onBeforeRequest({ urls: NETWORK_URLS }, (details, callback) => {
    const cancel = isLockdown() && blockedInLockdown(details.url);
    if (cancel) {
      const host = hostOf(details.url);
      if (!reported.has(host)) {
        reported.add(host);
        log.warn("[lockdown] blocked a request to", host);
      }
    }
    callback({ cancel });
  });
  if (isLockdown()) {
    setDictionaryUrl(target, false);
  }
}

/**
 * Guard the default session and every one created after it (an extension
 * view's `persist:ext:<id>` partition, electron-updater's). Call once, from
 * `whenReady`, before the first window exists.
 */
export function installNetworkBackstop(): void {
  guard(session.defaultSession);
  app.on("session-created", guard);
}

/**
 * Drop every connection every guarded session holds.
 *
 * Refusing new requests is not enough on its own: Chromium keeps an HTTP
 * keep-alive or HTTP/2 connection open for reuse after its last request, and
 * a websocket a page opened stays open. Measured: a fetch made just before
 * the mode went on left an ESTABLISHED socket to the server for as long as
 * anyone watched. So turning the mode on closes them all.
 */
export async function closeAllConnections(): Promise<void> {
  await Promise.all(
    [...guarded].map((target) =>
      target.closeAllConnections().catch((error: unknown) => {
        log.warn("[lockdown] could not close a session's connections:", error);
      }),
    ),
  );
}

/** Point every guarded session's spellcheck dictionary downloads at the real server, or at nothing. */
export function setSpellcheckDownloads(allowed: boolean): void {
  for (const target of guarded) {
    setDictionaryUrl(target, allowed);
  }
}
