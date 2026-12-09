/**
 * Whether Lockdown Mode is on, as every gate in main asks it.
 *
 * Read from the store once, when this module loads, which is before any
 * window or request exists, and held in memory after that. Every gate calls
 * `isLockdown()` on each request rather than caching it, so turning the mode
 * on takes effect at the next request without anything being re-installed.
 *
 * Only `lockdownSession.ts` writes it, through `ipcLockdown.ts`. The generic
 * `store:set` refuses the key (`lockdownPolicy.ts#isProtectedStoreKey`).
 */

import Store from "electron-store";

import { LOCKDOWN_STORE_KEY, normalizeLockdown } from "./lockdownPolicy";

const store = new Store();

let on = normalizeLockdown(store.get(LOCKDOWN_STORE_KEY));

export function isLockdown(): boolean {
  return on;
}

/**
 * Set the flag in memory and on disk. Off deletes the key, so a store nobody
 * ever locked down reads exactly as it did before the mode existed.
 */
export function writeLockdownFlag(next: boolean): void {
  on = next;
  if (next) {
    store.set(LOCKDOWN_STORE_KEY, true);
  } else {
    store.delete(LOCKDOWN_STORE_KEY);
  }
}

/** The one message every refusal carries, so a log search finds them all. */
export const LOCKDOWN_REFUSAL = "Lockdown Mode is on";
