import { Menu, app, ipcMain } from "electron";
import { renderMain } from "./lib/render.js";
import { window } from "./lib/window.js";
import { checkForUpdatesOnce, installUpdater, isQuittingForUpdate } from "./lib/autoUpdater.js";

import config from "./config.json";

import ffmpeg from "fluent-ffmpeg";

import path from "path";
import isDev from "electron-is-dev";
import log from "electron-log";

import { shellLib } from "./lib/shell.js";
import { electronInit } from "./lib/init.js";
import { fontLib } from "./lib/font.js";
import { presetLib } from "./lib/preset.js";
import { templateLib } from "./lib/template.js";
import {
  attachExtensionHost,
  extensionMenus,
  listExtensions,
  onExtensionMenusChanged,
  reloadExtensionHost,
  setExtensionDialogParent,
  setExtensionViewPoster,
  resumeExtensionHost,
  startExtensionHost,
  stopExtensionHost,
  suspendExtensionHost,
} from "./extension/host.js";
import { installExtensionProtocol, registerExtensionScheme, setExtensionDirResolver } from "./extension/scheme.js";
import { denyWebviewsElsewhere, guardWebviews, onWebviewAttached, setWebviewExtensionIds } from "./extension/webviewGuard.js";
import { forwardViewMessage } from "./extension/host.js";
import { installViewBridge, postToView, registerExtensionView } from "./extension/viewBridge.js";
import { watchUnpacked } from "./extension/watch.js";
import { unpackedPaths } from "./extension/settings.js";
import { scheduleMenuRebuild } from "./lib/menuRebuild.js";
import { ipcExtensionHost } from "./ipc/ipcExtensionHost.js";
import { ipcStore } from "./ipc/ipcStore.js";
import { ipcApp } from "./ipc/ipcApp.js";
import { ipcDialog } from "./ipc/ipcDialog.js";
import { ipcEditing } from "./ipc/ipcEditing.js";
import { ipcFilesystem } from "./ipc/ipcFilesystem.js";
import { ipcAutosave } from "./ipc/ipcAutosave.js";
import { downloadFfmpeg, validateFFmpeg } from "./validate.js";
import { ipcStream } from "./ipc/ipcStream.js";
import { ipcDesktopCapturer } from "./ipc/ipcDesktopCapturer.js";
import { ipcOverlayRecord } from "./ipc/ipcOverlayRecord.js";
import { closeRecorder } from "./lib/recorder.js";

import "./render/renderFrame.js";
import { ipcRenderV2 } from "./render/renderFrame.js";
import { ipcMedia } from "./ipc/ipcMedia.js";
import { ipcProxy } from "./ipc/ipcProxy.js";
import { ipcReverse } from "./ipc/ipcReverse.js";
import { ipcTranscribe } from "./ipc/ipcTranscribe.js";
import { ipcTts } from "./ipc/ipcTts.js";
import { ipcCloud } from "./ipc/ipcCloud.js";
import { ipcLockdown, setLockdownSession } from "./ipc/ipcLockdown.js";
import { isLockdown, writeLockdownFlag } from "./lib/lockdown.js";
import { createLockdownSession } from "./lib/lockdownSession.js";
import {
  closeAllConnections,
  installNetworkBackstop,
  setSpellcheckDownloads,
} from "./lib/lockdownNetwork.js";
import { resetCloudSession } from "./lib/cloud/cloudSession.js";
import { stopSelfHostedServer } from "./ipc/ipcSelfhosted.js";
import { ipcStorage } from "./ipc/ipcStorage.js";
import { ipcAnalyze } from "./ipc/ipcAnalyze.js";
import { runServer } from "./webServer.js";
import { ipcSelfhosted } from "./ipc/ipcSelfhosted.js";
import { ipcAi } from "./ipc/ipcAi.js";
import { attachBridge } from "./mcp/bridge.js";
import { initAutosave, onAutosaveChange, setMenuOpen } from "./lib/autosave.js";
import { installMenu } from "./lib/menu.js";
import { isMcpRunning, startMcpServer, stopMcpServer } from "./mcp/server.js";
import { hotReloadEnabled, watchRendererBundle } from "./lib/devReload.js";
import { createThrottlingHold } from "./lib/throttlingHold.js";
import {
  DEFAULT_UI_SCALE,
  UI_SCALE_STORE_KEY,
  coerceUiScale,
  normalizeUiScale,
  trafficLightPositionFor,
} from "./lib/uiScale.js";
import Store from "electron-store";

const store = new Store();

let resourcesPath = "";
export let mainWindow;

// How long the splash image stays up before the editor window is revealed.
const SPLASH_DURATION_MS = 3000;

log.info("App starting...");
if (isDev) {
  resourcesPath = ".";
  log.info("Running in development");
} else {
  resourcesPath = process.resourcesPath;
  log.info("Running in production");
}

// const FFMPEG_BIN_PATH = ffmpegConfig.FFMPEG_BIN_PATH;
// const FFMPEG_PATH = ffmpegConfig.FFMPEG_PATH;
// const FFPROBE_PATH = ffmpegConfig.FFPROBE_PATH;

// const createFfmpegDir = async () => {
//   let mkdir = await fsp.mkdir(FFMPEG_BIN_PATH, { recursive: true });
//   let status = mkdir == null ? false : true;
//   return { status: status };
// };

ipcMain.on("DOWNLOAD_FFMPEG", async (evt) => {
  downloadFfmpeg("ffmpeg");
});

ipcMain.on("CLIENT_READY", async (evt) => {
  evt.sender.send("EXIST_FFMPEG", resourcesPath, config);
});

ipcMain.handle("GET_METADATA", async (evt, bloburl, mediapath) => {
  const result = new Promise((resolve, reject) => {
    ffmpeg.ffprobe(mediapath, (err, metadata) => {
      console.log(mediapath, metadata, bloburl);
      resolve({
        bloburl: bloburl,
        metadata: metadata,
      });
    });
  });

  return result;
});
ipcMain.on("INIT", electronInit.init);
ipcMain.on("SELECT_DIR", ipcDialog.openDirectory);
ipcMain.on("OPEN_PATH", shellLib.openPath);
ipcMain.on("SHOW_ITEM_IN_FOLDER", shellLib.showItemInFolder);
ipcMain.on("OPEN_URL", shellLib.openUrl);
ipcMain.on("RENDER", renderMain.start);

ipcMain.handle("ffmpeg:combineFrame", renderMain.combineFrame);
ipcMain.handle(
  "ffmpeg:extractAudioFromVideo",
  renderMain.extractAudioFromVideo,
);

ipcMain.handle("dialog:openDirectory", ipcDialog.openDirectory);
ipcMain.handle("dialog:openFile", ipcDialog.openFile);
ipcMain.handle("dialog:openFiles", ipcDialog.openFiles);
ipcMain.handle("dialog:exportVideo", ipcDialog.exportVideo);
ipcMain.handle("dialog:saveProject", ipcDialog.saveProject);
ipcMain.handle("dialog:saveTemplate", ipcDialog.saveTemplate);
ipcMain.handle("dialog:saveSubtitles", ipcDialog.saveSubtitles);

ipcMain.handle("autosave:write", ipcAutosave.write);
ipcMain.handle("autosave:dropRings", ipcAutosave.dropRings);
ipcMain.handle("autosave:list", ipcAutosave.list);

ipcMain.handle("filesystem:getDirectory", ipcFilesystem.getDirectory);
ipcMain.handle("filesystem:mkdir", ipcFilesystem.makeDirectory);
ipcMain.handle("filesystem:emptyDirSync", ipcFilesystem.emptyDirectorySync);
ipcMain.handle("filesystem:writeFile", ipcFilesystem.writeFile);
ipcMain.handle("filesystem:writeFileEnsured", ipcFilesystem.writeFileEnsured);
ipcMain.handle("filesystem:readFile", ipcFilesystem.readFile);
ipcMain.handle("filesystem:removeDirectory", ipcFilesystem.removeDirectory);
ipcMain.handle("filesystem:removeFile", ipcFilesystem.removeFile);
ipcMain.handle("filesystem:existFile", ipcFilesystem.existFile);
ipcMain.handle(
  "filesystem:saveGeneratedAsset",
  ipcFilesystem.saveGeneratedAsset,
);

ipcMain.handle("store:set", ipcStore.set);
ipcMain.handle("store:get", ipcStore.get);
ipcMain.handle("store:delete", ipcStore.delete);

ipcMain.on("app:forceClose", ipcApp.forceClose);
ipcMain.on("app:restart", ipcApp.restart);

// The Edit menu's items are the editor's own commands, so the renderer hands
// a keystroke back here when the caret is in a text field. See `ipcEditing`.
ipcMain.on("editing:command", ipcEditing.run);

ipcMain.handle("stream:saveBufferToVideo", ipcStream.saveBufferToVideo);
ipcMain.handle("stream:saveBufferToAudio", ipcStream.saveBufferToAudio);
ipcMain.handle("stream:saveBufferToTempFile", ipcStream.saveBufferToTempFile);

ipcMain.handle("media:backgroundRemove", ipcMedia.backgroundRemove);
ipcMain.handle("media:info", ipcMedia.info);

// Proxy media. `generate` is long-running and reports on `proxy:progress`.
ipcMain.handle("proxy:list", ipcProxy.list);
ipcMain.handle("proxy:stats", ipcProxy.stats);
ipcMain.handle("proxy:inspect", ipcProxy.inspect);
ipcMain.handle("proxy:generate", ipcProxy.generate);
ipcMain.handle("proxy:clear", ipcProxy.clear);

// Clip reversal. `start` resolves when the file is made — minutes for heavy
// footage — and reports on `reverse:progress` in the meantime.
ipcMain.handle("reverse:start", ipcReverse.start);
ipcMain.handle("reverse:cancel", ipcReverse.cancel);

ipcMain.handle("transcribe:locales", ipcTranscribe.locales);
ipcMain.handle("transcribe:start", ipcTranscribe.start);
ipcMain.handle("transcribe:cancel", ipcTranscribe.cancel);
// Text-to-speech. The model is roughly 400MB and is fetched on first use, so
// `download` is its own call rather than a side effect of `start`. Both report
// on `tts:progress`, under different stages.
ipcMain.handle("tts:availability", ipcTts.availability);
ipcMain.handle("tts:download", ipcTts.download);
ipcMain.handle("tts:cancelDownload", ipcTts.cancelDownload);
ipcMain.handle("tts:start", ipcTts.start);
ipcMain.handle("tts:cancel", ipcTts.cancel);

ipcMain.handle("analyze:silences", ipcAnalyze.silences);

ipcMain.handle("app:getResourcesPath", ipcApp.getResourcesPath);
ipcMain.handle("app:getTempPath", ipcApp.getTempPath);
ipcMain.handle("app:getAppInfo", ipcApp.getAppInfo);
ipcMain.handle("font:getLists", fontLib.getFontList);
ipcMain.handle("font:getLocalFontLists", fontLib.getLocalFontList);
ipcMain.handle("font:getPresetFontLists", fontLib.getPresetFontList);

// For the length of an export, a contact sheet or a filmstrip with HTML
// graphics, which are rasterised from Chromium's own paint and get none from a
// minimised, throttled window. Applied to the window that asked, and to nothing
// else; `true` ends the hold and restores that window's own setting.
const throttlingHold = createThrottlingHold();
ipcMain.handle("editor:setBackgroundThrottling", (event, allowed: boolean) => {
  throttlingHold(event.sender, allowed === true);
  return true;
});

// The UI scale (`lib/uiScale.ts`), applied at once and kept for the next
// launch. The editor window's alone: any other page asking, an extension's
// view included, is refused rather than zoomed and remembered as the editor's
// choice. 100% deletes the key, so a user who never changes it keeps a config
// with nothing in it about scale.
ipcMain.handle("editor:uiScale", () => normalizeUiScale(store.get(UI_SCALE_STORE_KEY)));
ipcMain.handle("editor:setUiScale", (event, value: unknown) => {
  const scale = coerceUiScale(value);
  if (scale == null || mainWindow == null || event.sender !== mainWindow.webContents) {
    return { ok: false };
  }
  if (scale === DEFAULT_UI_SCALE) {
    store.delete(UI_SCALE_STORE_KEY);
  } else {
    store.set(UI_SCALE_STORE_KEY, scale);
  }
  mainWindow.webContents.setZoomFactor(scale);
  if (process.platform === "darwin") {
    mainWindow.setWindowButtonPosition(trafficLightPositionFor(scale));
  }
  return { ok: true, scale };
});

// Enumeration only. `presetLib` never parses a manifest and never opens a path
// the renderer chose — see its header for why the schema lives on the far side
// of this boundary.
ipcMain.handle("preset:list", presetLib.list);
ipcMain.handle("preset:userDirectory", presetLib.userDirectory);
ipcMain.handle(
  "preset:installLut",
  (_event, name: string, extension: string, bytes: Uint8Array) =>
    presetLib.installLut(name, extension, bytes),
);
ipcMain.handle(
  "preset:saveProgram",
  (
    _event,
    id: string,
    manifestJson: string,
    sources: Record<string, string>,
    assets: Record<string, string>,
  ) => presetLib.saveProgram(id, manifestJson, sources, assets),
);

// Enumeration and one delete. Installing a template is the renderer's job:
// a `.cttpl` is a zip, and the renderer owns the app's only zip library and
// the rule that decides what makes an archive a template. See `lib/template.ts`.
ipcMain.handle("template:list", templateLib.list);
ipcMain.handle("template:userDirectory", templateLib.userDirectory);
ipcMain.handle("template:remove", (_event, id: string) =>
  templateLib.remove(id),
);

// Lockdown Mode (`lib/lockdown.ts`). Only the editor window may change it,
// the rule `editor:setUiScale` keeps; any other page is answered the flag.
ipcMain.handle("lockdown:get", ipcLockdown.get);
ipcMain.handle("lockdown:set", (event, on: unknown) =>
  mainWindow != null && event.sender === mainWindow.webContents
    ? ipcLockdown.set(event, on)
    : ipcLockdown.get(),
);

// Cloud content. Every handler that would touch the network checks the setting
// and `net.isOnline()` first and answers without a request when either says
// no. The renderer names items by kind and id; main owns every URL and path.
ipcMain.handle("cloud:status", ipcCloud.status);
ipcMain.handle("cloud:setEnabled", ipcCloud.setEnabled);
ipcMain.handle("cloud:setUrl", ipcCloud.setUrl);
ipcMain.handle("cloud:catalog", ipcCloud.catalog);
ipcMain.handle("cloud:download", ipcCloud.download);
ipcMain.handle("cloud:cancel", ipcCloud.cancel);
ipcMain.handle("cloud:installedAssets", ipcCloud.installedAssets);
ipcMain.handle("cloud:gifPage", ipcCloud.gifPage);
ipcMain.handle("cloud:installedGifs", ipcCloud.installedGifs);
ipcMain.handle("cloud:installedSummary", ipcCloud.installedSummary);
ipcMain.handle("cloud:clearInstalled", ipcCloud.clearInstalled);

// Settings' Storage section. Main picks every folder; `openFolder` takes a name
// from a closed list, never a path.
ipcMain.handle("storage:tempSummary", ipcStorage.tempSummary);
ipcMain.handle("storage:clearTemp", ipcStorage.clearTemp);
ipcMain.handle("storage:recordingsSummary", ipcStorage.recordingsSummary);
ipcMain.handle("storage:clearRecordings", ipcStorage.clearRecordings);
ipcMain.handle("storage:openFolder", ipcStorage.openFolder);

ipcMain.handle("desktopCapturer:getSources", ipcDesktopCapturer.getSources);

// The editor calls only `show`. Everything below it is the recorder's engine
// renderer asking main for the four things a renderer cannot do: disk, the
// pointer, FFmpeg, and the tray. See `electron/ipc/ipcOverlayRecord.ts`.
ipcMain.handle("overlayRecord:show", ipcOverlayRecord.show);
ipcMain.handle("overlayRecord:close", ipcOverlayRecord.close);
ipcMain.handle("overlayRecord:sources", ipcOverlayRecord.sources);
ipcMain.handle("overlayRecord:platform", ipcOverlayRecord.platform);
ipcMain.handle("overlayRecord:permissions", ipcOverlayRecord.permissions);
ipcMain.handle(
  "overlayRecord:requestPermission",
  ipcOverlayRecord.requestPermission,
);
ipcMain.handle("overlayRecord:setTray", ipcOverlayRecord.setTray);
ipcMain.handle("overlayRecord:setOverlay", ipcOverlayRecord.setOverlay);
ipcMain.handle("overlayRecord:setDrawing", ipcOverlayRecord.setDrawing);
ipcMain.handle("overlayRecord:armDisplayMedia", ipcOverlayRecord.armDisplayMedia);
ipcMain.handle(
  "overlayRecord:disarmDisplayMedia",
  ipcOverlayRecord.disarmDisplayMedia,
);
ipcMain.handle("overlayRecord:start", ipcOverlayRecord.start);
// `handle`, not `on`: `append` resolves only once the pipe has room, and that
// resolution is the backpressure the encoder awaits — the same arrangement
// `render:v2:sendFrame` uses for export frames.
ipcMain.handle("overlayRecord:append", ipcOverlayRecord.append);
ipcMain.handle("overlayRecord:finishFile", ipcOverlayRecord.finishFile);
ipcMain.handle("overlayRecord:pause", ipcOverlayRecord.pause);
ipcMain.handle("overlayRecord:resume", ipcOverlayRecord.resume);
ipcMain.handle("overlayRecord:stroke", ipcOverlayRecord.stroke);
ipcMain.handle("overlayRecord:click", ipcOverlayRecord.click);
ipcMain.handle("overlayRecord:stop", ipcOverlayRecord.stop);
ipcMain.handle("overlayRecord:deliver", ipcOverlayRecord.deliver);
ipcMain.handle("overlayRecord:cancel", ipcOverlayRecord.cancel);
ipcMain.handle("overlayRecord:openFolder", ipcOverlayRecord.openFolder);

ipcMain.handle("ext:list", ipcExtensionHost.list);
ipcMain.handle("ext:hostState", ipcExtensionHost.hostState);
ipcMain.handle("ext:inspect", ipcExtensionHost.inspect);
ipcMain.handle("ext:install", ipcExtensionHost.install);
ipcMain.handle("ext:uninstall", ipcExtensionHost.uninstall);
ipcMain.handle("ext:setEnabled", ipcExtensionHost.setEnabled);
ipcMain.handle("ext:loadUnpacked", ipcExtensionHost.loadUnpacked);
ipcMain.handle("ext:openFolder", ipcExtensionHost.openFolder);
ipcMain.handle("ext:restart", ipcExtensionHost.restart);
ipcMain.handle("ext:log", ipcExtensionHost.log);
ipcMain.handle("ext:getConfig", ipcExtensionHost.getConfig);
ipcMain.handle("ext:setConfig", ipcExtensionHost.setConfig);
ipcMain.handle("ext:unpackedPaths", ipcExtensionHost.unpackedPaths);
ipcMain.handle("ext:dataContributions", ipcExtensionHost.dataContributions);

ipcMain.handle("selfhosted:run", ipcSelfhosted.run);

ipcMain.handle("ai:stt", ipcAi.stt);
ipcMain.handle("ai:text", ipcAi.text);
ipcMain.handle("ai:setKey", ipcAi.setKey);
ipcMain.handle("ai:getKey", ipcAi.getKey);
ipcMain.handle("ai:runMcpServer", ipcAi.runMcpServer);
ipcMain.handle("agent:getStatus", ipcAi.mcpStatus);

// `handle`, not `on`: `start` has to resolve after the spawn so frame 0 cannot
// race it, and `sendFrame` resolves only once the pipe has room, which is what
// applies backpressure now that frames are raw.
ipcMain.handle("render:v2:start", ipcRenderV2.start);
ipcMain.handle("render:v2:sendFrame", ipcRenderV2.sendFrame);
ipcMain.handle("render:v2:finishStream", ipcRenderV2.finishStream);
ipcMain.handle("render:v2:cancel", ipcRenderV2.cancel);

if (process.defaultApp) {
  if (process.argv.length >= 2) {
    app.setAsDefaultProtocolClient("cartcutapp", process.execPath, [
      path.resolve(process.argv[1]),
    ]);
  }
} else {
  app.setAsDefaultProtocolClient("cartcutapp");
}

const gotTheLock = app.requestSingleInstanceLock();
let deeplinkingUrl;

if (!gotTheLock) {
  app.quit();
} else {
  app.on("second-instance", (event, commandLine, workingDirectory) => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }

    if (process.platform == "win32") {
      deeplinkingUrl = commandLine.slice(1)[1];
      mainWindow.webContents.send("LOGIN_SUCCESS", deeplinkingUrl);
    }
  });

  // Before `whenReady`, because `registerSchemesAsPrivileged` is only read while
  // the protocol registry is still being assembled. Registering it later
  // leaves `cartcut-ext://` a non-standard scheme with no origin, and every
  // extension view becomes same-origin with every other.
  registerExtensionScheme();

  app.whenReady().then(() => {
    // Before any window or request exists, so nothing loads unguarded
    // (`lockdownNetwork.ts`). The listener reads the flag per request, so it
    // goes on whether or not Lockdown Mode is on.
    installNetworkBackstop();
    setLockdownSession(
      createLockdownSession({
        readFlag: isLockdown,
        writeFlag: writeLockdownFlag,
        isMcpRunning,
        mcpAutostart: () => store.get("mcp_autostart") !== false,
        stopMcp: () => stopMcpServer(),
        startMcp: async () => {
          const result = await startMcpServer();
          if (!result.ok) {
            log.warn("[mcp] could not start:", result.error);
          }
        },
        suspendExtensions: suspendExtensionHost,
        resumeExtensions: resumeExtensionHost,
        resetCloud: resetCloudSession,
        closeConnections: closeAllConnections,
        stopSelfHost: stopSelfHostedServer,
        setSpellcheckDownloads,
        checkForUpdatesOnce,
        rebuildMenu: () => {
          scheduleMenuRebuild();
          watchMenuOpen();
        },
        warn: (message, error) => log.warn(message, error),
      }),
    );

    // The editor loads hidden behind the splash and is revealed when it
    // closes, so the first thing on screen is the splash image and not a
    // half-painted editor.
    const splashWindow = window.createSplashWindow();
    splashWindow.once("ready-to-show", () => splashWindow.show());

    mainWindow = window.createMainWindow({
      show: false,
      uiScale: normalizeUiScale(store.get(UI_SCALE_STORE_KEY)),
    });

    // A dropped file must never replace the editor.
    //
    // Chromium's default action for a file dropped on a page is to navigate to
    // it, and the editor is a `file://` page, so that navigation is permitted:
    // one drop that no handler called `preventDefault` on and the whole app is
    // gone, replaced by a video player, with the project unsaved and no way
    // back. The renderer guards this too; the cost of the two disagreeing is
    // the user's work, so it is worth guarding twice.
    //
    // Scoped to the editor window on purpose. Bound to every `webContents` it
    // would also stop the `<webview>` the extension browser navigates freely.
    mainWindow.webContents.on("will-navigate", (event, url) => {
      if (url !== mainWindow.webContents.getURL()) {
        event.preventDefault();
        log.warn("[nav] blocked navigation to", url);
      }
    });

    // Development only, and only under `npm run start:hot`. See `devReload.ts`.
    if (hotReloadEnabled(isDev, process.env)) {
      watchRendererBundle(mainWindow.webContents, path.join(app.getAppPath(), "apps/app/dist"));
    }

    const revealEditor = () => {
      if (!splashWindow.isDestroyed()) splashWindow.destroy();
      if (!mainWindow.isDestroyed() && !mainWindow.isVisible()) {
        mainWindow.show();
        mainWindow.focus();
      }
    };

    setTimeout(revealEditor, SPLASH_DURATION_MS);

    validateFFmpeg();

    // The MCP tools reach the timeline through this window; without it every
    // tool call fails with "editor window is not available".
    attachBridge(mainWindow.webContents);

    // The extension system, in the order its parts depend on each other.
    //
    // The guard goes on before anything can attach a `<webview>`, the protocol
    // before a guest can ask for a file, and the host last because it is the
    // only one of the three that starts a process.
    setExtensionDirResolver((extId) => {
      const listing = listExtensions().find((entry) => entry.id === extId);
      return listing != null && listing.enabled ? listing.dir : null;
    });
    setWebviewExtensionIds(() =>
      listExtensions().filter((entry) => entry.enabled).map((entry) => entry.id),
    );
    setExtensionDialogParent(() => (mainWindow?.isDestroyed() ? null : mainWindow));
    setExtensionViewPoster(postToView);
    onWebviewAttached((contents, extId, viewId) => registerExtensionView(contents, extId, viewId));
    onExtensionMenusChanged(() => {
      // Through the scheduler rather than straight to `installMenu`, because
      // an extension can contribute items at any moment during activation and
      // rebuilding the bar closes whatever menu the user is reading.
      scheduleMenuRebuild();
      watchMenuOpen();
    });

    installExtensionProtocol();
    guardWebviews(mainWindow.webContents);
    denyWebviewsElsewhere(() => (mainWindow?.isDestroyed() ? null : mainWindow.webContents));
    installViewBridge(forwardViewMessage);
    attachExtensionHost(mainWindow.webContents);
    startExtensionHost();

    // Live reload for an unpacked extension. Only the folders a developer
    // pointed at are watched, so a user with none pays nothing.
    watchUnpacked(unpackedPaths(), reloadExtensionHost);

    // Checks once, now, and reports to the update card in this window. It may
    // answer before the page has loaded; the card asks for the last answer
    // when it mounts.
    installUpdater(mainWindow.webContents);

    // Reads the recovery cache and sweeps last run's debris, then draws the
    // File → Auto Save submenu. Not awaited: a slow or unreadable cache must
    // not hold up the editor, and the menu rebuilds itself when the list
    // arrives.
    //
    // The callback is set here rather than imported by `autosave.ts` so that
    // module keeps no dependency on the menu — it is the same reason
    // `recordTray.ts` takes its model from outside.
    onAutosaveChange(() => {
      installMenu();
      watchMenuOpen();
    });
    void initAutosave();
    watchMenuOpen();

    // Started here rather than behind the settings button so that Claude Code
    // can connect to a running Cartcut without the user first remembering to
    // switch something on. It listens on loopback and requires a bearer token
    // (`electron/mcp/server.ts`), and a failure to bind is not fatal — the
    // settings dialog reports it.
    // Not under Lockdown Mode, which keeps the bridge down
    // (`lockdownSession.ts` starts it when the mode goes off).
    if (store.get("mcp_autostart") !== false && !isLockdown()) {
      startMcpServer().then((result) => {
        if (!result.ok) {
          log.warn("[mcp] could not start:", result.error);
        }
      });
    }

    // window.createAutomaticCaptionWindow();

    /**
 * Track whether a menu is open, so a rebuild cannot close it.
 *
 * Re-attached after every `installMenu`, because `setApplicationMenu` replaces
 * the `Menu` instance and the listeners belong to the instance rather than to
 * the app. Cheap: two listeners on an object that is rebuilt at most once
 * every few seconds.
 */
function watchMenuOpen(): void {
  const menu = Menu.getApplicationMenu();
  if (menu == null) {
    return;
  }
  menu.on("menu-will-show", () => setMenuOpen(true));
  menu.on("menu-will-close", () => setMenuOpen(false));
}

mainWindow.on("close", function (e) {
      // `quitAndInstall` closes every window and relaunches once they are all
      // gone. Cancelled here, the close would go to the renderer, which ends
      // in `app.exit(0)`: the update installs and the app never comes back.
      // The card has already asked about unsaved work.
      if (isQuittingForUpdate()) {
        return;
      }
      e.preventDefault();
      mainWindow.webContents.send("WHEN_CLOSE_EVENT", "message");
    });
  });

  app.on("open-url", function (event, data) {
    mainWindow.webContents.send("LOGIN_SUCCESS", data);
  });
}

app.on("window-all-closed", function () {
  if (process.platform !== "darwin") app.quit();
});

// Release port 9826 on the way out, so relaunching does not hit EADDRINUSE.
let extensionsStopped = false;

app.on("will-quit", (event) => {
  // Second pass. The quit below re-enters this handler once the host has had
  // its chance, and this is where it is allowed through.
  if (extensionsStopped) {
    return;
  }
  extensionsStopped = true;

  // MCP first, so no tool call can arrive while the host it would reach is
  // being torn down.
  stopMcpServer();

  // Best effort. `ipcApp.forceClose` reaches `app.exit(0)`, which does not run
  // this, but a tray icon outliving its app is the one leftover a user can
  // see, so it is worth removing on every path that does.
  closeRecorder();

  // An extension's `deactivate` is where it flushes whatever it was holding,
  // and this handler cannot await. So the quit is deferred once, the host is
  // given its two seconds, and the app quits again.
  event.preventDefault();
  void stopExtensionHost().finally(() => app.quit());
});
