import { describe, expect, it } from "vitest";

import {
  LOCKDOWN_STORE_KEY,
  blockedInLockdown,
  externalOpenAllowedInLockdown,
  isLoopbackHost,
  isProtectedStoreKey,
  normalizeLockdown,
} from "./lockdownPolicy";

describe("normalizeLockdown", () => {
  it("is on only for true, so a hand-edited store cannot switch it either way by accident", () => {
    expect(normalizeLockdown(true)).toBe(true);
    for (const value of [undefined, null, false, "true", 1, {}, []]) {
      expect(normalizeLockdown(value)).toBe(false);
    }
  });
});

describe("blockedInLockdown", () => {
  it("refuses every network scheme aimed off this machine", () => {
    for (const url of [
      "https://cloud.cartcut.cartesiancs.com/v1/catalog/fx",
      "http://example.com/",
      "wss://example.com/socket",
      "ws://192.168.0.10:9825/",
      "ftp://example.com/file",
      "https://huggingface.co/model/resolve/main/model.onnx",
    ]) {
      expect(blockedInLockdown(url)).toBe(true);
    }
  });

  it("lets loopback through: a speech server the user runs here is not the internet", () => {
    for (const url of [
      "http://127.0.0.1:8000/api/audio/test",
      "http://localhost:9826/mcp",
      "http://[::1]:8000/",
      "http://127.255.0.1/",
      // The parser normalises these to 127.0.0.1 before the host is read.
      "http://127.1/",
      "http://0x7f000001/",
    ]) {
      expect(blockedInLockdown(url)).toBe(false);
    }
  });

  it("refuses names that only look like loopback", () => {
    for (const url of [
      "http://localhost.evil.com/",
      "http://127.0.0.1.evil.com/",
      "http://evil.com/?h=127.0.0.1",
      "http://0.0.0.0:9825/",
      "http://127.0.0.1@evil.com/",
    ]) {
      expect(blockedInLockdown(url), url).toBe(true);
    }
  });

  it("leaves schemes that never leave the process alone", () => {
    for (const url of [
      "file:///Users/me/a.mp4",
      "data:image/png;base64,AAAA",
      "blob:file:///1234",
      "cartcut-ext://hello/index.html",
      "devtools://devtools/bundled/inspector.html",
    ]) {
      expect(blockedInLockdown(url)).toBe(false);
    }
  });

  it("refuses what it cannot parse", () => {
    expect(blockedInLockdown("not a url")).toBe(true);
    expect(blockedInLockdown("")).toBe(true);
  });
});

describe("isLoopbackHost", () => {
  it("matches exact names only", () => {
    expect(isLoopbackHost("localhost")).toBe(true);
    expect(isLoopbackHost("[::1]")).toBe(true);
    expect(isLoopbackHost("127.0.0.1")).toBe(true);
    expect(isLoopbackHost("localhost.")).toBe(false);
    expect(isLoopbackHost("foo.localhost")).toBe(false);
    expect(isLoopbackHost("128.0.0.1")).toBe(false);
  });
});

describe("externalOpenAllowedInLockdown", () => {
  it("opens only what stays on this machine", () => {
    expect(
      externalOpenAllowedInLockdown(
        "x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture",
      ),
    ).toBe(true);
    expect(externalOpenAllowedInLockdown("file:///Users/me/Movies")).toBe(true);
  });

  it("refuses web links, mail and anything unreadable", () => {
    for (const url of [
      "https://github.com/cartesiancs/cartcut",
      "http://localhost:9825/",
      "mailto:someone@example.com",
      "not a url",
      42,
      undefined,
    ]) {
      expect(externalOpenAllowedInLockdown(url)).toBe(false);
    }
  });
});

describe("isProtectedStoreKey", () => {
  it("guards the flag, a dotted path into it, and any key that is not a string", () => {
    expect(isProtectedStoreKey(LOCKDOWN_STORE_KEY)).toBe(true);
    expect(isProtectedStoreKey(LOCKDOWN_STORE_KEY + ".on")).toBe(true);
    // electron-store reads an object as several keys at once.
    expect(isProtectedStoreKey({ [LOCKDOWN_STORE_KEY]: false })).toBe(true);
    expect(isProtectedStoreKey(undefined)).toBe(true);
  });

  it("leaves every other key to the passthrough", () => {
    for (const key of ["LANG", "cloud_api_enabled", "lockdown_mode_hint", "onboarding_done"]) {
      expect(isProtectedStoreKey(key)).toBe(false);
    }
  });
});
