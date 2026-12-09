import Store from "electron-store";
import { runServer, type RunningServer } from "../webServer";
import { LOCKDOWN_REFUSAL, isLockdown } from "../lib/lockdown";
const store = new Store();

/**
 * The self-hosted web build's server. It listens on every interface, so the
 * project's files are reachable from the local network while it runs; that is
 * why Lockdown Mode refuses to start it and closes it when the mode goes on.
 */
let running: RunningServer | null = null;

export const ipcSelfhosted = {
  run: async (event) => {
    if (isLockdown()) {
      return { status: 0, error: LOCKDOWN_REFUSAL };
    }
    if (running == null) {
      const started = runServer();
      running = started;
      const forget = () => {
        if (running === started) {
          running = null;
        }
      };
      started.server.once("close", forget);
      started.server.once("error", forget);
    }

    return { status: 1 };
  },
};

/** Close the self-hosted server and every connection to it. Nothing if it is not running. */
export function stopSelfHostedServer(): Promise<void> {
  const current = running;
  running = null;
  if (current == null) {
    return Promise.resolve();
  }
  // Bounded, because everything else Lockdown Mode does waits behind this:
  // new connections stop at once, and a client slow to say goodbye is not
  // worth holding the extension host up for.
  return Promise.race([
    current.close(),
    new Promise<void>((resolve) => setTimeout(resolve, CLOSE_WAIT_MS)),
  ]);
}

const CLOSE_WAIT_MS = 1000;
