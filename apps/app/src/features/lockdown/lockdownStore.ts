/**
 * Whether Lockdown Mode is on, as the settings dialog draws it.
 *
 * A mirror of main's flag and never a second copy of the rules: every gate is
 * in main. The one thing the renderer does on a change is re-read what main
 * now says about the cloud, because the cloud store caches the answer and its
 * grids would otherwise go on showing catalogs main will no longer serve.
 * Everything else follows from main: the extension host publishes its own
 * state, and the ⚡ panel asks for the bridge's status when it opens.
 */

import { createStore } from "zustand/vanilla";

import { refreshCloudStatus } from "../cloud/cloudStore";
import { lockdownPort, readLockdown, requestLockdown, type LockdownPort } from "./lockdownPort";

export interface ILockdownStore {
  /** Whether there is a bridge to ask. `false` on the web build. */
  available: boolean;
  /** The flag, as main last reported it. Off until main answers. */
  on: boolean;
  /** Main is turning everything off or back on; the switch waits for it. */
  pending: boolean;
}

export const lockdownStore = createStore<ILockdownStore>(() => ({
  available: false,
  on: false,
  pending: false,
}));

/** Read the flag once, from `App`. */
export async function startLockdown(port: LockdownPort | null = lockdownPort()): Promise<void> {
  lockdownStore.setState({ available: port != null });
  const on = await readLockdown(port);
  if (on != null) {
    lockdownStore.setState({ on });
  }
}

/**
 * Turn the mode on or off. The switch shows `pending` until main answers,
 * and then whatever main says, which is the old value if it refused.
 */
export async function setLockdown(
  on: boolean,
  port: LockdownPort | null = lockdownPort(),
  afterChange: () => Promise<void> = refreshCloudStatus,
): Promise<void> {
  if (port == null || lockdownStore.getState().pending) {
    return;
  }
  lockdownStore.setState({ pending: true });
  try {
    const result = await requestLockdown(on, port);
    if (result != null) {
      lockdownStore.setState({ on: result });
    }
  } finally {
    lockdownStore.setState({ pending: false });
  }
  await afterChange();
}
