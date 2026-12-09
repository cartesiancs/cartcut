/**
 * Lockdown Mode, from the renderer's side: the preload's two `lockdown`
 * calls as a narrow port.
 *
 * Main owns the flag and every gate it closes (`electron/lib/lockdown.ts`).
 * The renderer only asks and shows the answer. `null` where there is no
 * bridge, which is the web build: a page served over the network cannot
 * promise to make no connection, so the row renders disabled there, as the
 * cloud and storage rows do.
 */

export type LockdownPort = {
  get: () => Promise<{ on?: unknown } | undefined>;
  set: (on: boolean) => Promise<{ on?: unknown } | undefined>;
};

export function lockdownPort(): LockdownPort | null {
  const api = (globalThis as { electronAPI?: { req?: { lockdown?: Partial<LockdownPort> } } })
    ?.electronAPI?.req?.lockdown;
  return typeof api?.get === "function" && typeof api.set === "function"
    ? (api as LockdownPort)
    : null;
}

/** Whether the mode is on, or `null` with no bridge or no answer. */
export async function readLockdown(port = lockdownPort()): Promise<boolean | null> {
  if (port == null) {
    return null;
  }
  try {
    return (await port.get())?.on === true;
  } catch {
    return null;
  }
}

/**
 * Ask main to turn the mode on or off. Resolves once main has finished, with
 * the flag as it then stands, or `null` with no bridge or a failed call.
 */
export async function requestLockdown(on: boolean, port = lockdownPort()): Promise<boolean | null> {
  if (port == null) {
    return null;
  }
  try {
    return (await port.set(on))?.on === true;
  } catch {
    return null;
  }
}
