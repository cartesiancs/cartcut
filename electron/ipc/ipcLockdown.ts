/**
 * Settings ▸ Security's switch. `get` answers the flag; `set` runs the whole
 * transition (`lockdownSession.ts`) and answers once every step has run, so
 * the renderer can re-read the cloud's status knowing it is already settled.
 */

import type { IpcMainInvokeEvent } from "electron";

import { isLockdown } from "../lib/lockdown";
import type { LockdownSession } from "../lib/lockdownSession";

let session: LockdownSession | null = null;

/** Set once by `main.ts`, which owns the ports the transition needs. */
export function setLockdownSession(next: LockdownSession): void {
  session = next;
}

export const ipcLockdown = {
  get: async () => ({ on: isLockdown() }),

  set: async (_event: IpcMainInvokeEvent, on: unknown) => {
    if (typeof on !== "boolean" || session == null) {
      return { on: isLockdown() };
    }
    return { on: await session.set(on) };
  },
};
