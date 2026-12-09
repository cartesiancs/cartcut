/**
 * What turning Lockdown Mode on or off does, in order.
 *
 * Over a port record rather than importing the subsystems, so the order is a
 * node test and not a property of `main.ts`. Two rules carry it:
 *
 * - **The flag moves first.** Every gate reads `isLockdown()` per request, so
 *   once it is set nothing new starts while the slower steps (the extension
 *   host's grace period, closing the MCP sessions) are still running. Turned
 *   off, it is cleared first for the mirror reason: the extension host
 *   refuses to fork while it is set.
 * - **One failed step does not stop the others.** A bridge that will not
 *   close must not leave an extension running. Each step is logged and the
 *   next one runs.
 *
 * Transitions are queued, so two quick presses of the switch run one after
 * the other and never interleave.
 */

export type LockdownPorts = {
  readFlag(): boolean;
  writeFlag(on: boolean): void;

  isMcpRunning(): boolean;
  /** Whether the bridge starts with the app (`mcp_autostart` is not `false`). */
  mcpAutostart(): boolean;
  stopMcp(): Promise<void>;
  startMcp(): Promise<void>;

  suspendExtensions(): Promise<void>;
  resumeExtensions(): void;

  /** Abort cloud requests and downloads in flight, and forget every catalog. */
  resetCloud(): void;
  /** Drop the connections Chromium keeps open for reuse, and any open websocket. */
  closeConnections(): Promise<void>;
  stopSelfHost(): Promise<void>;
  setSpellcheckDownloads(allowed: boolean): void;
  /** Check for an update now, unless one was already checked this launch. */
  checkForUpdatesOnce(): void;
  /** Learn More is disabled while locked, so the menu is drawn again. */
  rebuildMenu(): void;

  warn(message: string, error: unknown): void;
};

export type LockdownSession = {
  /** Resolves with the flag as it stands once every step has run. */
  set(on: boolean): Promise<boolean>;
};

export function createLockdownSession(ports: LockdownPorts): LockdownSession {
  let queue: Promise<unknown> = Promise.resolve();
  /** Whether the bridge was up when the mode went on, so turning it off restores it. */
  let mcpWasRunning = false;

  const step = async (name: string, run: () => unknown): Promise<void> => {
    try {
      await run();
    } catch (error) {
      ports.warn(`[lockdown] ${name} failed`, error);
    }
  };

  const enter = async (): Promise<void> => {
    mcpWasRunning = ports.isMcpRunning();
    ports.writeFlag(true);
    await step("stop the MCP bridge", () => ports.stopMcp());
    await step("suspend extensions", () => ports.suspendExtensions());
    await step("reset the cloud session", () => ports.resetCloud());
    await step("close open connections", () => ports.closeConnections());
    await step("stop the self-hosted server", () => ports.stopSelfHost());
    await step("block spellcheck downloads", () => ports.setSpellcheckDownloads(false));
    await step("rebuild the menu", () => ports.rebuildMenu());
  };

  const leave = async (): Promise<void> => {
    ports.writeFlag(false);
    await step("resume extensions", () => ports.resumeExtensions());
    if (mcpWasRunning || ports.mcpAutostart()) {
      await step("start the MCP bridge", () => ports.startMcp());
    }
    mcpWasRunning = false;
    await step("allow spellcheck downloads", () => ports.setSpellcheckDownloads(true));
    await step("check for updates", () => ports.checkForUpdatesOnce());
    await step("rebuild the menu", () => ports.rebuildMenu());
  };

  return {
    set(on) {
      const run = queue.then(async () => {
        if (ports.readFlag() === on) {
          return on;
        }
        await (on ? enter() : leave());
        return ports.readFlag();
      });
      // A rejected transition must not wedge every later one behind it.
      queue = run.catch(() => undefined);
      return run;
    },
  };
}
