import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it } from "vitest";

import { lockdownPort, readLockdown, requestLockdown, type LockdownPort } from "./lockdownPort";
import { lockdownStore, setLockdown, startLockdown } from "./lockdownStore";

function fakePort(overrides: Partial<LockdownPort> = {}): LockdownPort & { asked: boolean[] } {
  const asked: boolean[] = [];
  let on = false;
  return {
    asked,
    get: async () => ({ on }),
    set: async (next) => {
      asked.push(next);
      on = next;
      return { on };
    },
    ...overrides,
  };
}

const gone = async () => Promise.reject(new Error("gone"));

describe("lockdownPort", () => {
  it("is null with no bridge, as in the web build", () => {
    expect(lockdownPort()).toBeNull();
  });
});

describe("readLockdown", () => {
  it("answers what main has, and only true is on", async () => {
    expect(await readLockdown(fakePort({ get: async () => ({ on: true }) }))).toBe(true);
    expect(await readLockdown(fakePort({ get: async () => ({ on: "yes" }) }))).toBe(false);
  });

  it("answers null with no bridge or a failed call", async () => {
    expect(await readLockdown(null)).toBeNull();
    expect(await readLockdown(fakePort({ get: gone }))).toBeNull();
  });
});

describe("requestLockdown", () => {
  it("answers the flag as main left it", async () => {
    const port = fakePort();
    expect(await requestLockdown(true, port)).toBe(true);
    expect(port.asked).toEqual([true]);
    // Main kept it on: the answer is what main says, not what was asked.
    expect(await requestLockdown(false, fakePort({ set: async () => ({ on: true }) }))).toBe(true);
  });

  it("answers null with no bridge or a failed call", async () => {
    expect(await requestLockdown(true, null)).toBeNull();
    expect(await requestLockdown(true, fakePort({ set: gone }))).toBeNull();
  });
});

describe("lockdownStore", () => {
  beforeEach(() => {
    lockdownStore.setState({ available: false, on: false, pending: false });
  });

  it("starts unavailable with no bridge, and reads the flag with one", async () => {
    await startLockdown(null);
    expect(lockdownStore.getState()).toMatchObject({ available: false, on: false });

    await startLockdown(fakePort({ get: async () => ({ on: true }) }));
    expect(lockdownStore.getState()).toMatchObject({ available: true, on: true });
  });

  it("is pending while main works, then shows main's answer and re-reads the cloud", async () => {
    let release: (value: { on: boolean }) => void = () => {};
    const port = fakePort({ set: () => new Promise((resolve) => (release = resolve)) });
    const refreshed: string[] = [];

    const done = setLockdown(true, port, async () => {
      refreshed.push("cloud");
    });
    expect(lockdownStore.getState().pending).toBe(true);
    expect(refreshed).toEqual([]);

    release({ on: true });
    await done;
    expect(lockdownStore.getState()).toMatchObject({ on: true, pending: false });
    expect(refreshed).toEqual(["cloud"]);
  });

  it("ignores a second press while the first is still running", async () => {
    let release: (value: { on: boolean }) => void = () => {};
    let calls = 0;
    const port = fakePort({
      set: () => {
        calls += 1;
        return new Promise((resolve) => (release = resolve));
      },
    });
    const first = setLockdown(true, port, async () => {});
    await setLockdown(false, port, async () => {});
    release({ on: true });
    await first;
    expect(calls).toBe(1);
    expect(lockdownStore.getState().on).toBe(true);
  });

  it("keeps the old value when main does not answer", async () => {
    lockdownStore.setState({ on: false });
    await setLockdown(true, fakePort({ set: gone }), async () => {});
    expect(lockdownStore.getState()).toMatchObject({ on: false, pending: false });
  });
});

function locale(name: string): Record<string, unknown> {
  const path = fileURLToPath(new URL(`../../locale/${name}.json`, import.meta.url));
  return JSON.parse(readFileSync(path, "utf8"));
}

function lookup(dict: Record<string, unknown>, dotted: string): unknown {
  return dotted
    .split(".")
    .reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], dict);
}

describe("Lockdown Mode's strings", () => {
  // `LocaleController.t` answers "" for a missing key, so a typo is a blank
  // label rather than an error anywhere.
  const keys = [
    "setting.section_security",
    "setting.lockdown",
    "setting.lockdown_detail",
    "setting.lockdown_desktop_only",
    "setting.cloud_lockdown",
  ];

  for (const name of ["en", "ko"]) {
    it(`finds every key in ${name}.json, with no em-dash or middle dot`, () => {
      const dict = locale(name);
      for (const key of keys) {
        const value = lookup(dict, key);
        expect(value, `${name}: ${key}`).toEqual(expect.stringMatching(/\S/));
        expect(value, `${name}: ${key}`).not.toMatch(/[\u2014\u00b7]/);
      }
    });
  }
});
