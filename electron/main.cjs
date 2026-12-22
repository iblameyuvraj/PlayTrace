const {
  app,
  BrowserWindow,
  Menu,
  Tray,
  ipcMain,
  nativeImage,
  protocol,
  screen,
  session,
  shell,
  systemPreferences,
} = require("electron");
const { execSync } = require("child_process");
const crypto = require("crypto");
const fs = require("fs");
const https = require("https");
const os = require("os");
const path = require("path");

const {
  discoverInstalledApps,
  pickCustomApp,
  resolveAppIcons,
} = require("./appsDiscovery.cjs");
const { PlayTraceLogger } = require("./logger.cjs");
const { PlayTraceRecorder } = require("./recorder.cjs");
const { ForegroundWatcher } = require("./watcher.cjs");
const { UploadCoordinator } = require("./uploader.cjs");

const isDev = !app.isPackaged;

// Must be called before app.whenReady() so <video> streaming & Range seeking work cleanly
protocol.registerSchemesAsPrivileged([
  {
    scheme: "playtrace-media",
    privileges: {
      standard: true,
      secure: true,
      stream: true,
      supportFetchAPI: true,
      bypassCSP: true,
    },
  },
]);
let mainWindow = null;
let overlayWindow = null;
let tray = null;
let isQuitting = false;
let isGameFocused = false;
let lastActiveWindow = null;
let detectedGame = null;

const OVERLAY_COLLAPSED = { width: 28, height: 108 };
const OVERLAY_EXPANDED = { width: 274, height: 176 };
let overlayEnabled = true;
let overlayExpanded = false;
let overlayCenterYRatio = 0.5;
let overlayDragStartY = 0;

function showOrCreateMainWindow() {
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    if (!mainWindow.isVisible()) mainWindow.show();
    mainWindow.focus();
  } else {
    createWindow();
  }
}

if (!isDev) {
  const gotTheLock = app.requestSingleInstanceLock();
  if (!gotTheLock) {
    app.exit(0);
  } else {
    app.on("second-instance", () => {
      app.whenReady().then(() => {
        showOrCreateMainWindow();
      });
    });
  }
}

function getHardwareDeviceId() {
  let rawId = "";
  try {
    if (process.platform === "darwin") {
      const out = execSync(
        "ioreg -rd1 -c IOPlatformExpertDevice | awk '/IOPlatformUUID/{print $3}'",
        { encoding: "utf8", timeout: 2000 },
      ).trim();
      rawId = out.replace(/"/g, "");
    } else if (process.platform === "win32") {
      const out = execSync(
        'reg query "HKEY_LOCAL_MACHINE\\SOFTWARE\\Microsoft\\Cryptography" /v MachineGuid',
        { encoding: "utf8", timeout: 2000 },
      );
      const match = out.match(/MachineGuid\s+REG_SZ\s+([^\r\n]+)/i);
      if (match) rawId = match[1].trim();
    }
  } catch {
    // Fallback below
  }

  if (!rawId) {
    const net = Object.values(os.networkInterfaces())
      .flat()
      .find((i) => i && !i.internal && i.mac && i.mac !== "00:00:00:00:00:00");
    rawId = `${os.hostname()}-${os.platform()}-${os.arch()}-${net?.mac || "nomac"}`;
  }

  return crypto.createHash("sha256").update(rawId).digest("hex");
}

function getSystemInfo() {
  const cpus = os.cpus() || [];
  const totalBytes = os.totalmem();
  const freeBytes = os.freemem();

  let diskTotalGb = null;
  let diskFreeGb = null;
  try {
    const stat = fs.statfsSync(app.getPath("userData"));
    const blockSize = stat.bsize || 4096;
    diskTotalGb = Number(((stat.blocks * blockSize) / 1024 ** 3).toFixed(2));
    diskFreeGb = Number(((stat.bavail * blockSize) / 1024 ** 3).toFixed(2));
  } catch {
    // Ignore statfs errors
  }

  const osType =
    process.platform === "darwin"
      ? "macOS"
      : process.platform === "win32"
        ? "Windows"
        : "Linux";

  return {
    os_type: osType,
    os_platform: process.platform,
    os_release: os.release(),
    arch: process.arch,
    hostname: os.hostname(),
    cpu_model: cpus[0]?.model?.trim() || "Unknown CPU",
    cpu_cores: cpus.length,
    ram_total_gb: Number((totalBytes / 1024 ** 3).toFixed(2)),
    ram_free_gb: Number((freeBytes / 1024 ** 3).toFixed(2)),
    disk_total_gb: diskTotalGb,
    disk_free_gb: diskFreeGb,
    device_fingerprint: getHardwareDeviceId(),
    app_version: app.getVersion(),
    collected_at: new Date().toISOString(),
  };
}

function getBufferRoot() {
  const root = path.join(app.getPath("userData"), "buffer");
  for (const sub of ["recording", "pending_upload", "uploaded"]) {
    fs.mkdirSync(path.join(root, sub), { recursive: true });
  }
  return root;
}

function listLocalRecordings() {
  const root = getBufferRoot();
  const items = [];
  for (const folder of ["pending_upload", "uploaded", "recording"]) {
    const dir = path.join(root, folder);
    if (!fs.existsSync(dir)) continue;
    for (const name of fs.readdirSync(dir)) {
      if (!/\.(mp4|mkv|webm)$/i.test(name)) continue;
      const fullPath = path.join(dir, name);
      try {
        const stat = fs.statSync(fullPath);
        let gameName = "Unknown Game";
        let gameId = "";
        let durationSec = null;
        let encoderUsed = null;
        let fps = null;
        let resolution = null;
        let bitrateKbps = null;
        let avgCpuPct = null;
        let sha256 = null;
        let sessionId = null;

        const metaPath = fullPath.replace(/\.(mp4|mkv|webm)$/i, ".json");
        if (fs.existsSync(metaPath)) {
          try {
            const meta = JSON.parse(fs.readFileSync(metaPath, "utf8"));
            if (meta?.gameName) gameName = String(meta.gameName);
            if (meta?.gameId) gameId = String(meta.gameId);
            if (typeof meta?.durationSec === "number") {
              durationSec = meta.durationSec;
            }
            if (meta?.encoderUsed) encoderUsed = String(meta.encoderUsed);
            if (typeof meta?.fps === "number") fps = meta.fps;
            if (meta?.resolution) resolution = String(meta.resolution);
            if (typeof meta?.bitrateKbps === "number") {
              bitrateKbps = meta.bitrateKbps;
            }
            if (typeof meta?.avgCpuPct === "number") avgCpuPct = meta.avgCpuPct;
            if (meta?.sha256) sha256 = String(meta.sha256);
            if (meta?.sessionId) sessionId = String(meta.sessionId);
          } catch {
            // ignore malformed sidecar
          }
        } else {
          // Fallback: infer from filename `<YYYY-MM-DD>_<game-slug>_chunk_001.mp4`
          const parts = name.replace(/\.(mp4|mkv|webm)$/i, "").split("_");
          if (parts.length >= 2 && /^\d{4}-\d{2}-\d{2}$/.test(parts[0])) {
            gameName = parts[1].replace(/-/g, " ");
          }
        }

        const relPath = `${folder}/${name}`;
        const mediaUrl = `playtrace-media://clip/${relPath
          .split("/")
          .map(encodeURIComponent)
          .join("/")}`;

        items.push({
          id: `${folder}:${name}`,
          fileName: name,
          path: fullPath,
          mediaUrl,
          status: folder,
          gameName,
          gameId,
          durationSec,
          encoderUsed,
          fps,
          resolution,
          bitrateKbps,
          avgCpuPct,
          sha256,
          sessionId,
          sizeBytes: stat.size,
          createdAt: stat.birthtime.toISOString(),
        });
      } catch {
        // skip unreadable file
      }
    }
  }
  items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return { bufferDir: root, items };
}

let recorder = null;
let watcher = null;
let uploader = null;
let logger = null;
let statusBroadcastTimer = null;

function buildCombinedStatus() {
  const rec = recorder
    ? recorder.getStatus()
    : {
        state: "idle",
        ffmpegOk: false,
        ffmpegVersion: null,
        ffmpegError: null,
        encoder: null,
        captureMode: "gfxcapture",
        activeGame: null,
        systemCpuPct: 0,
        recorderCpuPct: 0,
        encodingSpeed: null,
        liveFps: 0,
        elapsedSec: 0,
        lowerProfileHint: false,
        pendingUploadBytes: 0,
        totalBufferBytes: 0,
        freeDiskGb: null,
        settings: {},
        lastError: null,
        alert: null,
      };
  const uploadSummary = uploader
    ? uploader.getSummary()
    : { status: "idle", readyCount: 0, readyBytes: 0 };

  let screenPermission = "granted";
  if (process.platform === "darwin") {
    try {
      screenPermission = systemPreferences?.getMediaAccessStatus?.("screen") || "unknown";
    } catch {
      screenPermission = "unknown";
    }
  }

  return {
    ...rec,
    screenPermission,
    watcherActive: Boolean(watcher?.timer),
    isGameFocused,
    activeWindowExe: lastActiveWindow?.exeName || null,
    detectedGame: detectedGame
      ? { id: detectedGame.id, name: detectedGame.name, executable: detectedGame.executable }
      : null,
    upload: uploadSummary,
  };
}

function getSelectedAppsCachePath() {
  return path.join(app.getPath("userData"), "selected_apps_cache.json");
}

function loadCachedSelectedApps() {
  try {
    const p = getSelectedAppsCachePath();
    if (!fs.existsSync(p)) return [];
    const parsed = JSON.parse(fs.readFileSync(p, "utf8"));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveCachedSelectedApps(apps) {
  try {
    fs.writeFileSync(
      getSelectedAppsCachePath(),
      JSON.stringify(Array.isArray(apps) ? apps : [], null, 2),
      "utf8",
    );
  } catch {
    // ignore
  }
}

function getOverlayPrefsPath() {
  return path.join(app.getPath("userData"), "overlay_prefs.json");
}

function loadOverlayPrefs() {
  try {
    const p = getOverlayPrefsPath();
    if (!fs.existsSync(p)) return;
    const raw = JSON.parse(fs.readFileSync(p, "utf8"));
    if (typeof raw.enabled === "boolean") overlayEnabled = raw.enabled;
    if (typeof raw.centerYRatio === "number" && Number.isFinite(raw.centerYRatio)) {
      overlayCenterYRatio = Math.max(0.06, Math.min(0.94, raw.centerYRatio));
    }
  } catch {
    // ignore corrupt prefs
  }
}

function saveOverlayPrefs() {
  try {
    fs.writeFileSync(
      getOverlayPrefsPath(),
      JSON.stringify(
        { enabled: overlayEnabled, centerYRatio: overlayCenterYRatio },
        null,
        2,
      ),
      "utf8",
    );
  } catch {
    // ignore
  }
}

function getAutoLaunchPrefsPath() {
  return path.join(app.getPath("userData"), "autolaunch_prefs.json");
}

function loadAutoLaunchEnabled() {
  try {
    const p = getAutoLaunchPrefsPath();
    if (!fs.existsSync(p)) return true; // Enabled by default for cyber-cafe PCs
    const raw = JSON.parse(fs.readFileSync(p, "utf8"));
    return typeof raw.enabled === "boolean" ? raw.enabled : true;
  } catch {
    return true;
  }
}

function applyAutoLaunchSetting(enabled) {
  const clean = Boolean(enabled);
  try {
    fs.writeFileSync(
      getAutoLaunchPrefsPath(),
      JSON.stringify({ enabled: clean }, null, 2),
      "utf8",
    );
  } catch {
    // ignore
  }
  if (app.isPackaged && (process.platform === "win32" || process.platform === "darwin")) {
    try {
      app.setLoginItemSettings({
        openAtLogin: clean,
        openAsHidden: true,
        args: clean ? ["--background"] : [],
      });
    } catch {
      // ignore OS restriction errors
    }
  }
  return { enabled: clean, isPackaged: app.isPackaged };
}

function computeOverlayBounds() {
  const display = screen.getPrimaryDisplay();
  const { x: dx, y: dy, width: dw, height: dh } = display.bounds;
  const size = overlayExpanded ? OVERLAY_EXPANDED : OVERLAY_COLLAPSED;
  const desiredCenterY = dy + dh * overlayCenterYRatio;
  const y = Math.round(
    Math.max(dy, Math.min(dy + dh - size.height, desiredCenterY - size.height / 2)),
  );
  const x = Math.round(dx + dw - size.width);
  return { x, y, width: size.width, height: size.height };
}

function applyOverlayBounds() {
  if (!overlayWindow || overlayWindow.isDestroyed()) return;
  overlayWindow.setBounds(computeOverlayBounds(), false);
  overlayWindow.setAlwaysOnTop(true, "screen-saver", 1);
}

function createOverlayWindow() {
  if (process.platform !== "win32" && process.platform !== "darwin") return;
  if (overlayWindow && !overlayWindow.isDestroyed()) {
    if (overlayEnabled) {
      applyOverlayBounds();
      overlayWindow.showInactive();
    } else {
      overlayWindow.hide();
    }
    return;
  }

  const bounds = computeOverlayBounds();
  overlayWindow = new BrowserWindow({
    ...bounds,
    frame: false,
    transparent: true,
    backgroundColor: "#00000000",
    ...(process.platform === "darwin"
      ? { type: "panel", hiddenInMissionControl: true }
      : {}),
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    focusable: false,
    hasShadow: false,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  overlayWindow.setAlwaysOnTop(true, "screen-saver", 1);
  overlayWindow.setVisibleOnAllWorkspaces(true, {
    visibleOnFullScreen: true,
    skipTransformProcessType: true,
  });

  overlayWindow.once("ready-to-show", () => {
    if (overlayWindow && !overlayWindow.isDestroyed() && overlayEnabled) {
      applyOverlayBounds();
      overlayWindow.setAlwaysOnTop(true, "screen-saver", 1);
      overlayWindow.showInactive();
      overlayWindow.moveTop();
      overlayWindow.webContents.send("overlay:expanded", overlayExpanded);
      overlayWindow.webContents.send("recorder:status", buildCombinedStatus());
    }
  });

  overlayWindow.on("closed", () => {
    overlayWindow = null;
  });

  if (isDev) {
    overlayWindow.loadURL("http://localhost:5173/#overlay");
  } else {
    overlayWindow.loadFile(path.join(__dirname, "../dist/index.html"), {
      hash: "overlay",
    });
  }
}

function broadcastStatus() {
  const status = buildCombinedStatus();
  updateTrayMenu(status);
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send("recorder:status", status);
  }
  if (overlayWindow && !overlayWindow.isDestroyed()) {
    overlayWindow.webContents.send("recorder:status", status);
  }
}

function updateTrayMenu(status) {
  if (!tray) return;
  const recording = status.state === "recording";
  const label = recording
    ? `PlayTrace — Recording ${status.activeGame?.name || "session"}`
    : "PlayTrace — Armed (watching games)";
  tray.setToolTip(label);

  const menu = Menu.buildFromTemplate([
    { label, enabled: false },
    { type: "separator" },
    {
      label: "Show PlayTrace",
      click: () => {
        showOrCreateMainWindow();
      },
    },
    {
      label: "Show Edge Sidebar",
      type: "checkbox",
      checked: overlayEnabled,
      click: (item) => {
        overlayEnabled = Boolean(item.checked);
        saveOverlayPrefs();
        if (overlayEnabled) {
          createOverlayWindow();
          overlayWindow?.showInactive();
        } else {
          overlayWindow?.hide();
        }
        updateTrayMenu(buildCombinedStatus());
      },
    },
    ...(recording
      ? [
          {
            label: "Stop Recording",
            click: () => {
              recorder?.stopRecording();
            },
          },
        ]
      : []),
    { type: "separator" },
    {
      label: "Quit",
      click: () => {
        app.quit();
      },
    },
  ]);
  tray.setContextMenu(menu);
}

function createTray() {
  try {
    const iconPath = path.join(__dirname, "../build/icon.png");
    const img = nativeImage.createFromPath(iconPath);
    const trayIcon = img.isEmpty()
      ? img
      : img.resize({ width: 16, height: 16, quality: "best" });
    tray = new Tray(trayIcon);
    tray.on("click", showOrCreateMainWindow);
    tray.on("double-click", showOrCreateMainWindow);
    updateTrayMenu(buildCombinedStatus());
  } catch (err) {
    console.warn("[PlayTrace] Tray initialization failed:", err.message);
  }
}

function initCaptureSubsystem() {
  logger = new PlayTraceLogger({
    userDataDir: app.getPath("userData"),
    onEntry: (entry) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send("logs:entry", entry);
      }
    },
  });

  logger.info("SYSTEM", `PlayTrace agent booted (${process.platform} ${process.arch})`, {
    version: app.getVersion(),
  });

  uploader = new UploadCoordinator({
    getBufferRoot,
    shouldPause: () =>
      Boolean(recorder?.settings?.pauseUploadsWhileGaming && isGameFocused),
  });

  recorder = new PlayTraceRecorder({
    userDataDir: app.getPath("userData"),
    getBufferRoot,
    getFreshHwnd: () => lastActiveWindow?.hwnd || null,
    logger,
    onStatusChange: () => broadcastStatus(),
  });

  watcher = new ForegroundWatcher({
    onTick: ({ window, matchedApp }) => {
      lastActiveWindow = window;
      detectedGame = matchedApp || null;
    },
    onGameFocusChanged: (focused) => {
      isGameFocused = focused;
      if (overlayEnabled && overlayWindow && !overlayWindow.isDestroyed()) {
        overlayWindow.setAlwaysOnTop(true, "screen-saver", 1);
        overlayWindow.moveTop();
      }
      broadcastStatus();
    },
    onGameReady: ({ app: matchedApp, hwnd }) => {
      if (recorder.proc || recorder.isStarting) return;
      logger.info("WATCHER", `Detected focused app: ${matchedApp.name}`, {
        gameName: matchedApp.name,
        gameId: matchedApp.id,
        executable: matchedApp.executable,
      });
      recorder.startRecording({
        app: matchedApp,
        hwnd,
        isManualTest: false,
      });
    },
    onFocusLostTimeout: (info) => {
      if (
        (recorder.proc || recorder.isStarting) &&
        !recorder.activeSession?.isManualTest
      ) {
        logger.info(
          "WATCHER",
          `Stopping capture (${info?.reason || "focus_lost"}): ${info?.app?.name || "session"}`,
        );
        recorder.stopRecording();
      }
    },
  });

  // Load cached whitelisted apps immediately so the watcher is active right from launch
  const cachedApps = loadCachedSelectedApps();
  if (cachedApps.length > 0) {
    watcher.setSelectedApps(cachedApps);
    logger.info("WATCHER", `Armed watcher with ${cachedApps.length} cached app(s)`);
  }

  watcher.start();

  // Warm hardware encoder probe in the background on startup
  recorder.probeEncoders().catch(() => {});

  // Recover any playable leftover chunks from previous crash/shutdown
  recorder.recoverLeftoverChunks().then((count) => {
    if (count > 0) {
      logger.success("RECORDER", `Recovered ${count} leftover chunk(s) on startup.`);
      broadcastStatus();
    }
  });

  // Push live telemetry (FPS, CPU %, timer, active window) every 1s
  statusBroadcastTimer = setInterval(() => {
    broadcastStatus();
  }, 1000);
}

// IPC Handlers
ipcMain.handle("system:getInfo", async () => getSystemInfo());
ipcMain.handle("system:openScreenPermission", async () => {
  if (process.platform === "darwin") {
    await shell.openExternal(
      "x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture",
    );
  }
});
ipcMain.handle("apps:discover", async () => await discoverInstalledApps());
ipcMain.handle("apps:pickCustom", async () => await pickCustomApp(mainWindow));
ipcMain.handle("apps:resolveIcons", async (_e, targets) => await resolveAppIcons(targets));
ipcMain.handle("apps:syncSelected", async (_e, apps) => {
  saveCachedSelectedApps(apps);
  watcher?.setSelectedApps(apps);
  const count = Array.isArray(apps) ? apps.length : 0;
  logger?.info("WATCHER", `Synced ${count} whitelisted app(s)`);
  return { ok: true, count };
});
ipcMain.handle("logs:list", async (_e, opts) => ({
  items: logger ? logger.list(opts || {}) : [],
  logFilePath: logger ? logger.getLogFilePath() : "",
}));
ipcMain.handle("logs:write", async (_e, payload) => {
  if (!logger) return null;
  return logger.log(payload || {});
});
ipcMain.handle("logs:clear", async () => {
  if (!logger) return { ok: true };
  const res = logger.clear();
  logger.info("SYSTEM", "Local log history cleared by operator");
  return res;
});
ipcMain.handle("logs:openFolder", async () => {
  if (!logger) return;
  const dir = path.dirname(logger.getLogFilePath());
  if (fs.existsSync(dir)) {
    await shell.openPath(dir);
  }
});
ipcMain.handle("recordings:list", async () => listLocalRecordings());
ipcMain.handle("recordings:openFolder", async (_e, targetPath) => {
  const dir = targetPath || getBufferRoot();
  if (fs.existsSync(dir)) {
    await shell.openPath(dir);
  }
});
ipcMain.handle("recordings:openFile", async (_e, targetPath) => {
  if (!targetPath || typeof targetPath !== "string") return false;
  const root = path.resolve(getBufferRoot());
  const resolved = path.resolve(targetPath);
  const allowedPrefix = root.toLowerCase().endsWith(path.sep)
    ? root.toLowerCase()
    : `${root.toLowerCase()}${path.sep}`;
  if (!resolved.toLowerCase().startsWith(allowedPrefix)) return false;
  if (!/\.(mp4|mkv|webm)$/i.test(resolved) || !fs.existsSync(resolved)) {
    return false;
  }
  await shell.openPath(resolved);
  return true;
});
ipcMain.handle("settings:get", async () => recorder?.settings ?? {});
ipcMain.handle("settings:update", async (_e, patch) => {
  if (!recorder) return null;
  return recorder.updateSettings(patch || {});
});
ipcMain.handle("recorder:getStatus", async () => buildCombinedStatus());
ipcMain.handle("recorder:probe", async (_e, force = true) => {
  if (!recorder) return { ok: false, error: "Recorder not initialized." };
  return await recorder.probeEncoders({ force: Boolean(force) });
});
ipcMain.handle("recorder:startTest", async () => {
  if (!recorder) return { ok: false, error: "Recorder not initialized." };
  return await recorder.startRecording({
    app: { id: "manual:desktop-test", name: "Desktop Test" },
    hwnd: null,
    monitorIdx: 0,
    isManualTest: true,
  });
});
ipcMain.handle("recorder:stop", async () => {
  if (!recorder) return { ok: true };
  return await recorder.stopRecording();
});
ipcMain.handle("window:showMain", async () => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  }
});
ipcMain.handle("app:getAutoLaunch", async () => ({
  enabled: loadAutoLaunchEnabled(),
  isPackaged: app.isPackaged,
}));
ipcMain.handle("app:setAutoLaunch", async (_e, enabled) =>
  applyAutoLaunchSetting(enabled),
);
ipcMain.handle("network:checkSignal", async () => {
  const probeUrl = (url) =>
    new Promise((resolve) => {
      const start = Date.now();
      const req = https.request(
        url,
        { method: "HEAD", timeout: 3500 },
        (res) => {
          res.resume();
          resolve({ ok: true, rttMs: Math.max(1, Date.now() - start) });
        },
      );
      req.on("timeout", () => {
        req.destroy();
        resolve({ ok: false, rttMs: null });
      });
      req.on("error", () => {
        resolve({ ok: false, rttMs: null });
      });
      req.end();
    });

  let probe = await probeUrl("https://www.google.com/generate_204");
  if (!probe.ok) {
    probe = await probeUrl("https://1.1.1.1/cdn-cgi/trace");
  }

  if (!probe.ok || probe.rttMs == null) {
    return { online: false, rttMs: null, bars: 0, label: "Offline" };
  }

  const rttMs = probe.rttMs;
  let bars = 1;
  let label = "Weak";
  if (rttMs <= 80) {
    bars = 4;
    label = "Excellent";
  } else if (rttMs <= 180) {
    bars = 3;
    label = "Good";
  } else if (rttMs <= 380) {
    bars = 2;
    label = "Fair";
  }

  return { online: true, rttMs, bars, label };
});
ipcMain.handle("overlay:getEnabled", async () => overlayEnabled);
ipcMain.handle("overlay:setEnabled", async (_e, enabled) => {
  overlayEnabled = Boolean(enabled);
  saveOverlayPrefs();
  if (overlayEnabled) {
    createOverlayWindow();
    if (overlayWindow && !overlayWindow.isDestroyed()) {
      applyOverlayBounds();
      overlayWindow.showInactive();
    }
  } else if (overlayWindow && !overlayWindow.isDestroyed()) {
    overlayExpanded = false;
    overlayWindow.hide();
  }
  updateTrayMenu(buildCombinedStatus());
  return overlayEnabled;
});
ipcMain.handle("overlay:setExpanded", async (_e, expanded) => {
  overlayExpanded = Boolean(expanded);
  if (overlayWindow && !overlayWindow.isDestroyed()) {
    applyOverlayBounds();
    overlayWindow.setAlwaysOnTop(true, "screen-saver", 1);
    overlayWindow.moveTop();
    overlayWindow.webContents.send("overlay:expanded", overlayExpanded);
  }
  return overlayExpanded;
});
ipcMain.on("overlay:dragStart", () => {
  if (!overlayWindow || overlayWindow.isDestroyed()) return;
  overlayDragStartY = overlayWindow.getBounds().y;
});
ipcMain.on("overlay:dragMove", (_e, deltaY) => {
  if (!overlayWindow || overlayWindow.isDestroyed()) return;
  const display = screen.getPrimaryDisplay();
  const { x: dx, y: dy, width: dw, height: dh } = display.bounds;
  const size = overlayExpanded ? OVERLAY_EXPANDED : OVERLAY_COLLAPSED;
  const nextY = Math.round(
    Math.max(dy, Math.min(dy + dh - size.height, overlayDragStartY + Number(deltaY || 0))),
  );
  const nextX = Math.round(dx + dw - size.width);
  overlayCenterYRatio = Math.max(
    0.05,
    Math.min(0.95, (nextY + size.height / 2 - dy) / Math.max(1, dh)),
  );
  overlayWindow.setBounds({ x: nextX, y: nextY, width: size.width, height: size.height }, false);
});
ipcMain.on("overlay:dragEnd", () => {
  saveOverlayPrefs();
});

function createWindow({ startHidden = false } = {}) {
  mainWindow = new BrowserWindow({
    width: 1180,
    height: 780,
    minWidth: 420,
    minHeight: 540,
    icon: path.join(__dirname, "../build/icon.png"),
    titleBarStyle: process.platform === "darwin" ? "hiddenInset" : "default",
    backgroundColor: "#000000",
    show: false,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.once("ready-to-show", () => {
    if (mainWindow && !mainWindow.isDestroyed() && !startHidden) {
      mainWindow.show();
      mainWindow.focus();
    }
  });

  mainWindow.on("minimize", () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send("app:lockRequested");
    }
  });

  // Closing window (X) hides to Tray and locks UI instead of stopping capture
  mainWindow.on("close", (event) => {
    if (!isQuitting) {
      event.preventDefault();
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send("app:lockRequested");
        if (process.platform === "darwin" && mainWindow.isFullScreen()) {
          mainWindow.once("leave-full-screen", () => {
            if (mainWindow && !mainWindow.isDestroyed()) mainWindow.hide();
          });
          mainWindow.setFullScreen(false);
        } else {
          mainWindow.hide();
        }
      }
    }
  });

  mainWindow.webContents.on("did-fail-load", (_e, code, desc) => {
    console.error("[PlayTrace] did-fail-load:", code, desc);
    if (isDev && mainWindow && !mainWindow.isDestroyed()) {
      setTimeout(() => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.loadURL("http://localhost:5173");
        }
      }, 800);
    }
  });

  mainWindow.on("closed", () => {
    mainWindow = null;
    if (overlayWindow && !overlayWindow.isDestroyed()) {
      overlayWindow.destroy();
      overlayWindow = null;
    }
  });

  if (isDev) {
    mainWindow.loadURL("http://localhost:5173");
  } else {
    mainWindow.loadFile(path.join(__dirname, "../dist/index.html"));
  }
}

function registerMediaProtocol() {
  const mimeForExt = (filePath) => {
    const ext = path.extname(filePath).toLowerCase();
    if (ext === ".webm") return "video/webm";
    if (ext === ".mkv") return "video/x-matroska";
    return "video/mp4";
  };

  protocol.handle("playtrace-media", (request) => {
    try {
      const url = new URL(request.url);
      if (url.host !== "clip") {
        return new Response("Not Found", { status: 404 });
      }
      const relParts = url.pathname
        .split("/")
        .filter(Boolean)
        .map((p) => decodeURIComponent(p));
      if (relParts.length < 2) {
        return new Response("Bad Request", { status: 400 });
      }

      const root = path.resolve(getBufferRoot());
      const resolved = path.resolve(root, ...relParts);
      const allowedPrefix = root.toLowerCase().endsWith(path.sep)
        ? root.toLowerCase()
        : `${root.toLowerCase()}${path.sep}`;

      if (!resolved.toLowerCase().startsWith(allowedPrefix)) {
        return new Response("Forbidden", { status: 403 });
      }
      if (!/\.(mp4|mkv|webm)$/i.test(resolved) || !fs.existsSync(resolved)) {
        return new Response("Not Found", { status: 404 });
      }

      const stat = fs.statSync(resolved);
      const total = stat.size;
      const contentType = mimeForExt(resolved);
      const rangeHeader = request.headers.get("range");

      let start = 0;
      let end = Math.max(0, total - 1);
      let statusCode = 200;

      if (rangeHeader && total > 0) {
        const m = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader.trim());
        if (m) {
          start = m[1] ? parseInt(m[1], 10) : 0;
          end = m[2] ? parseInt(m[2], 10) : total - 1;
          if (!Number.isFinite(start) || start < 0) start = 0;
          if (!Number.isFinite(end) || end >= total) end = total - 1;
          if (start > end || start >= total) {
            return new Response(null, {
              status: 416,
              headers: { "Content-Range": `bytes */${total}` },
            });
          }
          statusCode = 206;
        }
      }

      const chunkSize = total > 0 ? end - start + 1 : 0;
      const nodeStream = fs.createReadStream(resolved, { start, end });
      let closed = false;
      const webStream = new ReadableStream({
        start(controller) {
          nodeStream.on("data", (chunk) => {
            if (closed) return;
            try {
              controller.enqueue(
                chunk instanceof Uint8Array ? chunk : new Uint8Array(chunk),
              );
            } catch {
              closed = true;
              nodeStream.destroy();
            }
          });
          nodeStream.on("end", () => {
            if (closed) return;
            closed = true;
            try {
              controller.close();
            } catch {
              // ignore
            }
          });
          nodeStream.on("error", (err) => {
            if (closed) return;
            closed = true;
            try {
              controller.error(err);
            } catch {
              // ignore
            }
          });
        },
        cancel() {
          closed = true;
          nodeStream.destroy();
        },
      });

      const headers = {
        "Content-Type": contentType,
        "Accept-Ranges": "bytes",
        "Content-Length": String(chunkSize),
        "Cache-Control": "no-store",
      };
      if (statusCode === 206) {
        headers["Content-Range"] = `bytes ${start}-${end}/${total}`;
      }

      return new Response(webStream, { status: statusCode, headers });
    } catch {
      return new Response("Internal Error", { status: 500 });
    }
  });
}

app.whenReady().then(() => {
  registerMediaProtocol();
  session.defaultSession.setPermissionRequestHandler(
    (_webContents, permission, callback) => {
      if (permission === "geolocation") {
        callback(true);
        return;
      }
      callback(false);
    },
  );

  loadOverlayPrefs();
  applyAutoLaunchSetting(loadAutoLaunchEnabled());

  const loginState =
    process.platform === "darwin" || process.platform === "win32"
      ? app.getLoginItemSettings()
      : {};
  const startedInBackground =
    process.argv.includes("--background") ||
    Boolean(loginState?.wasOpenedAtLogin || loginState?.wasOpenedAsHidden);

  initCaptureSubsystem();
  createTray();
  createWindow({ startHidden: startedInBackground });
  createOverlayWindow();

  screen.on("display-metrics-changed", () => {
    applyOverlayBounds();
  });

  app.on("activate", () => {
    showOrCreateMainWindow();
  });
});

app.on("before-quit", async (event) => {
  if (isQuitting) return;
  if (statusBroadcastTimer) {
    clearInterval(statusBroadcastTimer);
    statusBroadcastTimer = null;
  }
  watcher?.stop();
  if (recorder?.proc) {
    event.preventDefault();
    isQuitting = true;
    await recorder.stopRecording();
    if (overlayWindow && !overlayWindow.isDestroyed()) {
      overlayWindow.destroy();
      overlayWindow = null;
    }
    recorder.destroy();
    app.quit();
    return;
  }
  isQuitting = true;
  if (overlayWindow && !overlayWindow.isDestroyed()) {
    overlayWindow.destroy();
    overlayWindow = null;
  }
  recorder?.destroy();
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
