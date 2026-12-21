const path = require("path");

const POLL_INTERVAL_MS = 2000;
const FOCUS_START_MATCHES = 2; // Start after 2 consecutive matching checks (~4s)
const FOCUS_LOST_STOP_MS = 20000; // Wait 20s after focus loss before stopping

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

function isBlockedLauncher(exePath) {
  const base = path.basename(exePath || "").toLowerCase();
  return BLOCKED_LAUNCHER_EXES.has(base);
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

    return function getForegroundWindowInfo() {
      const hwndPtr = GetForegroundWindow();
      if (!hwndPtr) return null;
      const hwnd = koffi.address(hwndPtr);
      if (!hwnd || hwnd === 0n) return null;

      const pidOut = [0];
      GetWindowThreadProcessId(hwndPtr, pidOut);
      let pid = pidOut[0];
      if (!pid) return null;

      let exePath = getExePathForPid(pid);

      // Windows Store / UWP apps (e.g. Solitaire & Casual Games) run inside ApplicationFrameHost.exe.
      // Resolve the real child app PID via EnumChildWindows while keeping the outer HWND for gfxcapture!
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

class ForegroundWatcher {
  constructor(callbacks = {}) {
    this.callbacks = callbacks;
    this.selectedApps = [];
    this.timer = null;
    this.probe = createWin32Probe();
    this.consecutiveMatches = 0;
    this.pendingAppId = null;
    this.activeApp = null;
    this.focusLostSince = null;
    this.isGameFocused = false;
    this.lastWindow = null;
  }

  setSelectedApps(apps) {
    this.selectedApps = Array.isArray(apps) ? apps : [];
  }

  matchApp(exePath) {
    if (!exePath || isBlockedLauncher(exePath)) return null;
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
    this.timer = setInterval(() => this.tick(), POLL_INTERVAL_MS);
    this.tick();
  }

  stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.consecutiveMatches = 0;
    this.pendingAppId = null;
    this.activeApp = null;
    this.focusLostSince = null;
    this.setGameFocused(false);
  }

  setGameFocused(focused) {
    if (this.isGameFocused === focused) return;
    this.isGameFocused = focused;
    this.callbacks.onGameFocusChanged?.(focused);
  }

  tick() {
    if (!this.probe) return;
    const win = this.probe();
    this.lastWindow = win;
    const matched = win?.exePath ? this.matchApp(win.exePath) : null;

    this.callbacks.onTick?.({
      window: win,
      matchedApp: matched,
      isGameFocused: Boolean(matched),
    });

    if (matched) {
      this.focusLostSince = null;
      this.setGameFocused(true);

      if (this.activeApp && this.activeApp.id === matched.id) {
        // Keep active session alive with updated HWND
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
      if (!this.focusLostSince) {
        this.focusLostSince = Date.now();
        this.callbacks.onFocusLost?.({ app: this.activeApp });
      } else if (Date.now() - this.focusLostSince >= FOCUS_LOST_STOP_MS) {
        const lostApp = this.activeApp;
        this.activeApp = null;
        this.focusLostSince = null;
        this.callbacks.onFocusLostTimeout?.({ app: lostApp });
      }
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
