const { execFile } = require("child_process");
const path = require("path");
const { promisify } = require("util");

const execFileAsync = promisify(execFile);

const POLL_INTERVAL_MS = 2000;
const FOCUS_START_MATCHES = 2; // Start after 2 consecutive matching checks (~4s)
const FOCUS_LOST_STOP_MS = process.platform === "darwin" ? 8000 : 20000;
const OWN_APP_FOCUS_STOP_MS = 3000;

function isPidAlive(pid) {
  if (!pid || typeof pid !== "number" || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err?.code === "EPERM";
  }
}

function isOwnAppWindow(win) {
  if (!win) return false;
  const base = path.basename(win.exePath || "").toLowerCase();
  const appName = String(win.appName || "").toLowerCase();
  const bundleId = String(win.bundleId || "").toLowerCase();
  return (
    base === "playtrace.exe" ||
    base === "electron.exe" ||
    appName === "playtrace" ||
    appName === "electron" ||
    bundleId === "com.github.electron" ||
    bundleId === "com.yuvrajsoni.playtrace"
  );
}

const BLOCKED_LAUNCHER_EXES = new Set([
  "riotclientservices.exe",
  "riotclientux.exe",
  "riotclientuxrender.exe",
  "riotclientcrashhandler.exe",
  "steam.exe",
  "steamwebhelper.exe",
  "epicgameslauncher.exe",
  "epicwebhelper.exe",
  "battle.net.exe",
  "agent.exe",
  "upc.exe",
  "ubisoftconnect.exe",
  "eadesktop.exe",
  "ealocalhostsvc.exe",
  "origin.exe",
  "galaxyclient.exe",
  "rockstarlauncher.exe",
  "socialclubhelper.exe",
  "xboxpcapp.exe",
  "xboxpcappce.exe",
  "playtrace.exe",
  "electron.exe",
]);

const BLOCKED_MAC_BUNDLE_IDS = new Set([
  "com.github.electron",
  "com.yuvrajsoni.playtrace",
  "com.valvesoftware.steam",
  "com.valvesoftware.steam.helper",
  "com.epicgames.epicgameslauncher",
  "com.riotgames.riotgames.riotclient",
  "net.battle.app",
]);

const BLOCKED_MAC_APP_NAMES = new Set([
  "playtrace",
  "electron",
  "steam",
  "epic games launcher",
  "riot client",
  "battle.net",
]);

function isBlockedLauncher(exePath, winMeta = null) {
  const base = path.basename(exePath || "").toLowerCase();
  if (BLOCKED_LAUNCHER_EXES.has(base)) return true;

  if (process.platform === "darwin" && winMeta) {
    const bid = String(winMeta.bundleId || "").toLowerCase();
    const appName = String(winMeta.appName || "").toLowerCase();
    if (bid && BLOCKED_MAC_BUNDLE_IDS.has(bid)) return true;
    if (appName && BLOCKED_MAC_APP_NAMES.has(appName)) return true;
  }
  return false;
}

function normalizeWinPath(p) {
  return String(p || "")
    .replace(/\//g, "\\")
    .replace(/\\+$/, "")
    .toLowerCase();
}

function createWin32Probe() {
  if (process.platform !== "win32") return null;
  try {
    const koffi = require("koffi");
    const user32 = koffi.load("user32.dll");
    const kernel32 = koffi.load("kernel32.dll");

    const WNDENUMPROC = koffi.proto(
      "bool __stdcall PT_WNDENUMPROC(void *hwnd, intptr_t lParam)",
    );
    const GetForegroundWindow = user32.func("void *__stdcall GetForegroundWindow()");
    const EnumChildWindows = user32.func(
      "bool __stdcall EnumChildWindows(void *parent, PT_WNDENUMPROC *cb, intptr_t lParam)",
    );
    const GetWindowThreadProcessId = user32.func(
      "uint32_t __stdcall GetWindowThreadProcessId(void *hWnd, _Out_ uint32_t *lpdwProcessId)",
    );
    const OpenProcess = kernel32.func(
      "void *__stdcall OpenProcess(uint32_t access, bool inherit, uint32_t pid)",
    );
    const QueryFullProcessImageNameW = kernel32.func(
      "bool __stdcall QueryFullProcessImageNameW(void *hProc, uint32_t flags, _Out_ uint16_t *exeName, _Inout_ uint32_t *size)",
    );
    const CloseHandle = kernel32.func("bool __stdcall CloseHandle(void *h)");

    const PROCESS_QUERY_LIMITED_INFORMATION = 0x1000;

    const getExePathForPid = (targetPid) => {
      if (!targetPid) return "";
      const hProc = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, targetPid);
      if (!hProc) return "";
      try {
        const buf = Buffer.alloc(1024 * 2);
        const size = [1024];
        if (QueryFullProcessImageNameW(hProc, 0, buf, size)) {
          return buf.toString("utf16le", 0, size[0] * 2);
        }
        return "";
      } finally {
        CloseHandle(hProc);
      }
    };

    const resolveUwpChildPid = (frameHwnd, hostPid) => {
      let realPid = 0;
      const cb = koffi.register((childHwnd) => {
        const childPidOut = [0];
        GetWindowThreadProcessId(childHwnd, childPidOut);
        if (childPidOut[0] && childPidOut[0] !== hostPid) {
          realPid = childPidOut[0];
          return false; // Stop enumerating once real UWP process is found
        }
        return true;
      }, koffi.pointer(WNDENUMPROC));
      try {
        EnumChildWindows(frameHwnd, cb, 0);
      } finally {
        koffi.unregister(cb);
      }
      return realPid;
    };

    return async function getForegroundWindowInfo() {
      const hwndPtr = GetForegroundWindow();
      if (!hwndPtr) return null;
      const hwnd = koffi.address(hwndPtr);
      if (!hwnd || hwnd === 0n) return null;

      const pidOut = [0];
      GetWindowThreadProcessId(hwndPtr, pidOut);
      let pid = pidOut[0];
      if (!pid) return null;

      let exePath = getExePathForPid(pid);

      // Windows Store / UWP apps run inside ApplicationFrameHost.exe.
      if (path.basename(exePath || "").toLowerCase() === "applicationframehost.exe") {
        const childPid = resolveUwpChildPid(hwndPtr, pid);
        if (childPid) {
          const childExe = getExePathForPid(childPid);
          if (childExe) {
            pid = childPid;
            exePath = childExe;
          }
        }
      }

      return {
        hwnd: hwnd.toString(),
        pid,
        exePath,
        exeName: path.basename(exePath || ""),
      };
    };
  } catch (err) {
    console.warn("[PlayTrace Watcher] Win32 koffi probe unavailable:", err.message);
    return null;
  }
}

/**
 * macOS native frontmost app probe via `lsappinfo`.
 * Requires zero AppleEvents / Automation permission popups.
 */
function createMacProbe() {
  if (process.platform !== "darwin") return null;

  return async function getMacFrontAppInfo() {
    try {
      const { stdout: frontAsn } = await execFileAsync("lsappinfo", ["front"], {
        timeout: 1500,
      });
      const asn = String(frontAsn || "").trim();
      if (!asn) return null;

      const { stdout: infoOut } = await execFileAsync(
        "lsappinfo",
        [
          "info",
          "-only",
          "name,bundleid,bundlepath,executablepath,pid",
          asn,
        ],
        { timeout: 1500 },
      );

      const headerMatch = infoOut.match(/^"([^"]+)"/);
      const bundleIdMatch = infoOut.match(/bundleID="([^"]*)"/);
      const bundlePathMatch = infoOut.match(/bundle path="([^"]*)"/);
      const execPathMatch = infoOut.match(/executable path="([^"]*)"/);
      const pidMatch = infoOut.match(/\bpid\s*=\s*(\d+)/);

      const appName = headerMatch ? headerMatch[1].trim() : "";
      const bundleId = bundleIdMatch ? bundleIdMatch[1].trim() : "";
      const bundlePath = bundlePathMatch ? bundlePathMatch[1].trim() : "";
      const exePath = execPathMatch ? execPathMatch[1].trim() : bundlePath;
      const pid = pidMatch ? Number(pidMatch[1]) : 0;

      if (!appName && !bundleId && !exePath) return null;

      return {
        hwnd: null,
        pid,
        appName,
        bundleId,
        bundlePath,
        exePath,
        exeName: appName || path.basename(bundlePath || exePath || ""),
      };
    } catch {
      return null;
    }
  };
}

class ForegroundWatcher {
  constructor(callbacks = {}) {
    this.callbacks = callbacks;
    this.selectedApps = [];
    this.timer = null;
    this.tickInFlight = false;
    this.probe =
      process.platform === "win32"
        ? createWin32Probe()
        : process.platform === "darwin"
          ? createMacProbe()
          : null;
    this.consecutiveMatches = 0;
    this.pendingAppId = null;
    this.activeApp = null;
    this.activePid = null;
    this.focusLostSince = null;
    this.isGameFocused = false;
    this.lastWindow = null;
  }

  setSelectedApps(apps) {
    this.selectedApps = Array.isArray(apps) ? apps : [];
  }

  matchApp(win) {
    if (!win) return null;
    const exePath = win.exePath || "";
    if (isBlockedLauncher(exePath, win)) return null;

    if (process.platform === "darwin") {
      const winBundleId = String(win.bundleId || "").toLowerCase();
      const winBundlePath = String(win.bundlePath || "").replace(/\/+$/, "").toLowerCase();
      const winExePath = String(exePath).toLowerCase();
      const winAppName = String(win.appName || "").toLowerCase();
      const winExeBase = path.basename(winExePath);

      for (const app of this.selectedApps) {
        if (!app) continue;
        const appId = String(app.id || "").toLowerCase();
        const appPath = String(app.path || "").replace(/\/+$/, "").toLowerCase();
        const appExe = path.basename(String(app.executable || "")).toLowerCase();
        const appName = String(app.name || "").toLowerCase();

        if (winBundleId && appId && winBundleId === appId) {
          return app;
        }
        if (appPath) {
          if (winBundlePath && winBundlePath === appPath) return app;
          if (winExePath && (winExePath === appPath || winExePath.startsWith(`${appPath}/`))) {
            return app;
          }
        }
        if (appExe && winExeBase && appExe === winExeBase) {
          return app;
        }
        if (appName && winAppName && appName === winAppName) {
          return app;
        }
      }
      return null;
    }

    if (!exePath) return null;
    const normExe = normalizeWinPath(exePath);
    const exeBase = path.basename(normExe);

    // 1. Exact executable basename match
    for (const app of this.selectedApps) {
      if (!app?.executable) continue;
      const appExe = path.basename(String(app.executable)).toLowerCase();
      if (appExe && appExe.endsWith(".exe") && appExe === exeBase) {
        return app;
      }
    }

    // 2. Install folder match (skip overly short/root folders)
    for (const app of this.selectedApps) {
      if (!app?.path) continue;
      const normAppPath = normalizeWinPath(app.path);
      const installDir = normAppPath.endsWith(".exe")
        ? path.dirname(normAppPath)
        : normAppPath;
      if (!installDir || installDir.length < 10) continue;
      if (normExe.startsWith(`${installDir}\\`)) {
        return app;
      }
    }

    return null;
  }

  start() {
    if (this.timer || !this.probe) return;
    this.timer = setInterval(() => {
      this.tick().catch(() => {});
    }, POLL_INTERVAL_MS);
    this.tick().catch(() => {});
  }

  stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.tickInFlight = false;
    this.consecutiveMatches = 0;
    this.pendingAppId = null;
    this.activeApp = null;
    this.activePid = null;
    this.focusLostSince = null;
    this.setGameFocused(false);
  }

  setGameFocused(focused) {
    if (this.isGameFocused === focused) return;
    this.isGameFocused = focused;
    this.callbacks.onGameFocusChanged?.(focused);
  }

  async tick() {
    if (!this.probe || this.tickInFlight) return;
    this.tickInFlight = true;
    try {
      const win = await this.probe();
      this.lastWindow = win;
      const matched = win ? this.matchApp(win) : null;

      this.callbacks.onTick?.({
        window: win,
        matchedApp: matched,
        isGameFocused: Boolean(matched),
      });

      if (matched) {
        this.focusLostSince = null;
        this.setGameFocused(true);

        if (this.activeApp && this.activeApp.id === matched.id) {
          this.activePid = win.pid || this.activePid;
          this.callbacks.onActiveGameAlive?.({
            app: matched,
            hwnd: win.hwnd,
            pid: win.pid,
            exePath: win.exePath,
          });
          return;
        }

        if (this.pendingAppId === matched.id) {
          this.consecutiveMatches += 1;
        } else {
          this.pendingAppId = matched.id;
          this.consecutiveMatches = 1;
        }

        if (this.consecutiveMatches >= FOCUS_START_MATCHES) {
          this.activeApp = matched;
          this.activePid = win.pid || null;
          this.pendingAppId = null;
          this.consecutiveMatches = 0;
          this.callbacks.onGameReady?.({
            app: matched,
            hwnd: win.hwnd,
            pid: win.pid,
            exePath: win.exePath,
          });
        }
        return;
      }

      // No match in foreground
      this.pendingAppId = null;
      this.consecutiveMatches = 0;
      this.setGameFocused(false);

      if (this.activeApp) {
        // If the game process itself exited, stop immediately instead of waiting
        if (this.activePid && !isPidAlive(this.activePid)) {
          const lostApp = this.activeApp;
          this.activeApp = null;
          this.activePid = null;
          this.focusLostSince = null;
          this.callbacks.onFocusLostTimeout?.({ app: lostApp, reason: "exited" });
          return;
        }

        const timeoutMs = isOwnAppWindow(win)
          ? OWN_APP_FOCUS_STOP_MS
          : FOCUS_LOST_STOP_MS;

        if (!this.focusLostSince) {
          this.focusLostSince = Date.now();
          this.callbacks.onFocusLost?.({ app: this.activeApp });
        } else if (Date.now() - this.focusLostSince >= timeoutMs) {
          const lostApp = this.activeApp;
          this.activeApp = null;
          this.activePid = null;
          this.focusLostSince = null;
          this.callbacks.onFocusLostTimeout?.({ app: lostApp, reason: "focus_lost" });
        }
      }
    } finally {
      this.tickInFlight = false;
    }
  }
}

module.exports = {
  ForegroundWatcher,
  isBlockedLauncher,
  POLL_INTERVAL_MS,
  FOCUS_START_MATCHES,
  FOCUS_LOST_STOP_MS,
};
