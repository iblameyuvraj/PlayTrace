const { app, BrowserWindow, ipcMain, session, shell } = require("electron");
const { execSync } = require("child_process");
const crypto = require("crypto");
const fs = require("fs");
const os = require("os");
const path = require("path");

const {
  discoverInstalledApps,
  pickCustomApp,
  resolveAppIcons,
} = require("./appsDiscovery.cjs");

const isDev = !app.isPackaged;
let mainWindow = null;

if (!isDev) {
  const gotTheLock = app.requestSingleInstanceLock();
  if (!gotTheLock) {
    app.quit();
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
        // Check optional JSON metadata sidecar (`<filename>.json`) for game tag & duration
        let gameName = "Unknown Game";
        let gameId = "";
        let durationSec = null;
        const metaPath = fullPath.replace(/\.(mp4|mkv|webm)$/i, ".json");
        if (fs.existsSync(metaPath)) {
          try {
            const meta = JSON.parse(fs.readFileSync(metaPath, "utf8"));
            if (meta?.gameName) gameName = String(meta.gameName);
            if (meta?.gameId) gameId = String(meta.gameId);
            if (typeof meta?.durationSec === "number") {
              durationSec = meta.durationSec;
            }
          } catch {
            // ignore malformed sidecar
          }
        } else {
          // Fallback: infer from filename `<YYYY-MM-DD>_<game>_chunk_001.mp4`
          const parts = name.replace(/\.(mp4|mkv|webm)$/i, "").split("_");
          if (parts.length >= 2 && /^\d{4}-\d{2}-\d{2}$/.test(parts[0])) {
            gameName = parts[1].replace(/-/g, " ");
          }
        }

        items.push({
          id: `${folder}:${name}`,
          fileName: name,
          path: fullPath,
          status: folder,
          gameName,
          gameId,
          durationSec,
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

ipcMain.handle("system:getInfo", async () => {
  return getSystemInfo();
});

ipcMain.handle("apps:discover", async () => {
  return await discoverInstalledApps();
});

ipcMain.handle("apps:pickCustom", async () => {
  return await pickCustomApp(mainWindow);
});

ipcMain.handle("apps:resolveIcons", async (_event, targets) => {
  return await resolveAppIcons(targets);
});

ipcMain.handle("recordings:list", async () => {
  return listLocalRecordings();
});

ipcMain.handle("recordings:openFolder", async (_event, targetPath) => {
  const dir = targetPath || getBufferRoot();
  if (fs.existsSync(dir)) {
    await shell.openPath(dir);
  }
});

function createWindow() {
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
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.show();
      mainWindow.focus();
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

  if (isDev) {
    mainWindow.loadURL("http://localhost:5173");
  } else {
    mainWindow.loadFile(path.join(__dirname, "../dist/index.html"));
  }
}

app.whenReady().then(() => {
  session.defaultSession.setPermissionRequestHandler(
    (_webContents, permission, callback) => {
      if (permission === "geolocation") {
        callback(true);
        return;
      }
      callback(false);
    },
  );

  createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
