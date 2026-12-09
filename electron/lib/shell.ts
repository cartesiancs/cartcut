import { shell } from "electron";
import log from "electron-log";

import { isLockdown } from "./lockdown";
import { externalOpenAllowedInLockdown } from "./lockdownPolicy";

/**
 * `shell.openExternal`, unless Lockdown Mode is on and the URL would go
 * online: a web link opens a browser that connects on the app's behalf.
 * Answers whether it opened.
 */
export async function openExternalGuarded(url: unknown): Promise<boolean> {
  if (isLockdown() && !externalOpenAllowedInLockdown(url)) {
    log.warn("[lockdown] refused to open", typeof url === "string" ? url.slice(0, 200) : url);
    return false;
  }
  if (typeof url !== "string") {
    return false;
  }
  await shell.openExternal(url);
  return true;
}

export const shellLib = {
  openUrl: async (evt, url) => {
    await openExternalGuarded(url);
  },
  openPath: async (evt, path) => {
    shell.openPath(path);
  },
  /**
   * Reveal a *file* in the OS file manager, selected.
   *
   * `openPath` on a file opens it — an exported .mp4 would launch a video
   * player — which is not what "Open Saved Folder" means.
   */
  showItemInFolder: async (evt, path) => {
    shell.showItemInFolder(path);
  },
};
