import { describe, expect, it } from "vitest";

import { hostNotice, isHostLockedDown, type HostStateName, type IHostStateStore } from "./hostState";

function at(state: HostStateName, lastError: string | null = null): IHostStateStore {
  return { state, crashes: 0, lastError, report: () => {} };
}

describe("hostNotice", () => {
  it("says nothing while the host is fine or deliberately stopped", () => {
    for (const state of ["idle", "starting", "ready", "stopped"] as const) {
      expect(hostNotice(at(state, "old error"))).toBeNull();
    }
  });

  it("offers no restart while one is already under way", () => {
    expect(hostNotice(at("restarting", "exit code 1"))).toEqual({
      label: "Restarting",
      detail: "exit code 1",
      restartable: false,
    });
  });

  it("offers a restart once main has given up", () => {
    expect(hostNotice(at("degraded"))).toEqual({
      label: "Stopped",
      detail: null,
      restartable: true,
    });
  });

  it("says Lockdown Mode is why nothing runs, and offers no restart it would refuse", () => {
    const notice = hostNotice(at("suspended"));
    expect(notice).toMatchObject({ label: "Lockdown Mode", icon: "shield", restartable: false });
    expect(notice?.detail).toMatch(/Settings/);
  });
});

describe("isHostLockedDown", () => {
  it("is true only while suspended", () => {
    const names: HostStateName[] = ["idle", "starting", "ready", "degraded", "restarting", "stopped"];
    for (const state of names) {
      expect(isHostLockedDown(at(state))).toBe(false);
    }
    expect(isHostLockedDown(at("suspended"))).toBe(true);
  });
});
