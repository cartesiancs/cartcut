import { describe, expect, it } from "vitest";

import { createLockdownSession, type LockdownPorts } from "./lockdownSession";

type Harness = {
  ports: LockdownPorts;
  /** Each step, with the flag as it stood when the step ran. */
  calls: string[];
  flag: () => boolean;
  warnings: string[];
};

function harness(
  options: {
    on?: boolean;
    mcpRunning?: boolean;
    autostart?: boolean;
    failing?: keyof LockdownPorts;
  } = {},
): Harness {
  let flag = options.on ?? false;
  let mcpRunning = options.mcpRunning ?? false;
  const calls: string[] = [];
  const warnings: string[] = [];
  const record = (name: keyof LockdownPorts) => () => {
    calls.push(`${name}@${flag ? "on" : "off"}`);
    if (options.failing === name) {
      throw new Error(name + " broke");
    }
  };

  const ports: LockdownPorts = {
    readFlag: () => flag,
    writeFlag: (on) => {
      calls.push(`writeFlag:${on}`);
      flag = on;
    },
    isMcpRunning: () => mcpRunning,
    mcpAutostart: () => options.autostart ?? true,
    stopMcp: async () => {
      record("stopMcp")();
      mcpRunning = false;
    },
    startMcp: async () => {
      record("startMcp")();
      mcpRunning = true;
    },
    suspendExtensions: async () => record("suspendExtensions")(),
    resumeExtensions: record("resumeExtensions"),
    resetCloud: record("resetCloud"),
    closeConnections: async () => record("closeConnections")(),
    stopSelfHost: async () => record("stopSelfHost")(),
    setSpellcheckDownloads: (allowed) => calls.push(`spellcheck:${allowed}@${flag ? "on" : "off"}`),
    checkForUpdatesOnce: record("checkForUpdatesOnce"),
    rebuildMenu: record("rebuildMenu"),
    warn: (message) => warnings.push(message),
  };
  return { ports, calls, flag: () => flag, warnings };
}

describe("createLockdownSession", () => {
  it("turning on sets the flag first, then takes everything down in order", async () => {
    const h = harness({ mcpRunning: true });
    expect(await createLockdownSession(h.ports).set(true)).toBe(true);
    expect(h.calls).toEqual([
      "writeFlag:true",
      "stopMcp@on",
      "suspendExtensions@on",
      "resetCloud@on",
      "closeConnections@on",
      "stopSelfHost@on",
      "spellcheck:false@on",
      "rebuildMenu@on",
    ]);
  });

  it("turning off clears the flag first, then brings back what was there", async () => {
    const h = harness({ mcpRunning: true });
    const session = createLockdownSession(h.ports);
    await session.set(true);
    h.calls.length = 0;

    expect(await session.set(false)).toBe(false);
    expect(h.calls).toEqual([
      "writeFlag:false",
      "resumeExtensions@off",
      "startMcp@off",
      "spellcheck:true@off",
      "checkForUpdatesOnce@off",
      "rebuildMenu@off",
    ]);
  });

  it("does nothing at all when asked for the value it already has", async () => {
    const on = harness({ on: true });
    expect(await createLockdownSession(on.ports).set(true)).toBe(true);
    expect(on.calls).toEqual([]);

    const off = harness({ on: false });
    expect(await createLockdownSession(off.ports).set(false)).toBe(false);
    expect(off.calls).toEqual([]);
  });

  it("leaves the bridge down on the way out when it was off and does not start with the app", async () => {
    const h = harness({ mcpRunning: false, autostart: false });
    const session = createLockdownSession(h.ports);
    await session.set(true);
    await session.set(false);
    expect(h.calls).not.toContain("startMcp@off");
  });

  it("starts the bridge on the way out when it starts with the app, even if it was down", async () => {
    // Locked at launch: the bridge never came up, and `mcp_autostart` says it should have.
    const h = harness({ on: true, mcpRunning: false, autostart: true });
    await createLockdownSession(h.ports).set(false);
    expect(h.calls).toContain("startMcp@off");
  });

  it("restores a bridge started by hand even when it does not start with the app", async () => {
    const h = harness({ mcpRunning: true, autostart: false });
    const session = createLockdownSession(h.ports);
    await session.set(true);
    await session.set(false);
    expect(h.calls).toContain("startMcp@off");
  });

  it("goes on past a step that fails, so one stuck subsystem cannot leave another running", async () => {
    const h = harness({ mcpRunning: true, failing: "stopMcp" });
    expect(await createLockdownSession(h.ports).set(true)).toBe(true);
    expect(h.calls).toContain("suspendExtensions@on");
    expect(h.calls).toContain("resetCloud@on");
    expect(h.calls).toContain("stopSelfHost@on");
    expect(h.warnings).toEqual(["[lockdown] stop the MCP bridge failed"]);
  });

  it("runs two quick presses one after the other, never interleaved", async () => {
    const h = harness();
    const session = createLockdownSession(h.ports);
    const first = session.set(true);
    const second = session.set(false);
    expect(await first).toBe(true);
    expect(await second).toBe(false);

    const enteredLast = h.calls.lastIndexOf("rebuildMenu@on");
    const leftFirst = h.calls.indexOf("writeFlag:false");
    expect(enteredLast).toBeGreaterThan(-1);
    expect(leftFirst).toBeGreaterThan(enteredLast);
    expect(h.flag()).toBe(false);
  });
});
