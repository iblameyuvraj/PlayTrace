const { app, dialog, shell } = require("electron");
const { execFile } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { promisify } = require("util");

const execFileAsync = promisify(execFile);

const EXCLUDED_KEYWORDS = [
  "system settings",
  "system preferences",
  "settings",
  "control panel",
  "finder",
  "safari",
  "google chrome",
  "brave browser",
  "microsoft edge",
  "firefox",
  "arc",
  "opera",
  "activity monitor",
  "task manager",
  "terminal",
  "iterm",
  "warp",
  "utilities",
  "disk utility",
  "console",
  "keychain",
  "migration assistant",
  "font book",
  "screenshot",
  "preview",
  "calculator",
  "calendar",
  "notes",
  "reminders",
  "messages",
  "facetime",
  "mail",
  "maps",
  "photos",
  "music",
  "podcasts",
  "news",
  "stocks",
  "weather",
  "home",
  "shortcuts",
  "time machine",
  "voice memos",
  "automator",
  "textedit",
  "stickies",
  "dictionary",
  "quicktime",
  "books",
  "freeform",
  "passwords",
  "tips",
  "image capture",
  "grapher",
  "bluetooth",
  "script editor",
  "system information",
  "visual studio code",
  "vs code",
  "xcode",
  "android studio",
  "cursor",
  "antigravity",
  "intellij",
  "pycharm",
  "webstorm",
  "slack",
  "zoom",
  "microsoft teams",
  "notion",
  "obsidian",
  "figma",
  "adobe ",
  "photoshop",
  "premiere",
  "illustrator",
  "after effects",
  "microsoft word",
  "microsoft excel",
  "microsoft powerpoint",
  "outlook",
  "onedrive",
  "dropbox",
  "docker",
  "postman",
  "tableplus",
  "chatgpt",
  "claude",
  "codex",
  "whatsapp",
  "telegram",
  "playtrace",
  "meesho",
  "auraflow",
  "hermes",
  "flipclock",
  "uninstall",
  "updater",
  "crashpad",
  "helper",
];

const EXCLUDED_BUNDLE_PREFIXES = [
  "com.apple.",
  "com.microsoft.vscode",
  "com.google.chrome",
  "com.brave.browser",
  "com.openai.",
  "com.anthropic.",
  "net.whatsapp.",
  "com.tinyspeck.",
  "us.zoom.",
  "com.figma.",
  "com.adobe.",
  "com.docker.",
  "com.postmanlabs.",
  "com.yuvrajsoni.",
];

const KNOWN_GAME_KEYWORDS = [
  "valorant",
  "counter-strike",
  "cs2",
  "csgo",
  "dota",
  "league of legends",
  "gta",
  "grand theft auto",
  "cyberpunk",
  "elden ring",
  "fortnite",
  "apex legends",
  "pubg",
  "bgmi",
  "overwatch",
  "minecraft",
  "roblox",
  "ea sports fc",
  "fifa",
  "rocket league",
  "call of duty",
  "warzone",
  "witcher",
  "red dead",
  "hogwarts",
  "baldurs gate",
  "baldur's gate",
  "hollow knight",
  "stardew valley",
  "terraria",
  "hades",
  "chess",
  "solitaire",
  "mahjong",
  "candy crush",
  "sudoku",
  "asphalt",
  "genshin",
  "honkai",
  "zenless",
  "wuthering",
  "palworld",
  "rust",
  "ark",
  "forza",
  "f1 ",
  "need for speed",
  "tekken",
  "street fighter",
  "mortal kombat",
  "spider-man",
  "god of war",
  "the last of us",
  "halo",
  "doom",
  "quake",
  "fallout",
  "skyrim",
  "starfield",
  "rainbow six",
  "assassin's creed",
  "far cry",
  "fc 24",
  "fc 25",
  "fc 26",
  "nba 2k",
  "sims",
  "deadlock",
  "marvel rivals",
  "delta force",
  "bluestacks",
  "ldplayer",
  "gameloop",
  "mumu",
  "nox",
  "ppsspp",
  "retroarch",
  "rpcs3",
  "pcsx2",
  "dolphin",
  "ryujinx",
  "yuzu",
  "citra",
  "openemu",
];

const LAUNCHER_KEYWORDS = [
  "steam",
  "epic games",
  "riot client",
  "battle.net",
  "ubisoft connect",
  "ea app",
  "origin",
  "gog galaxy",
  "rockstar games",
  "xbox",
  "bluestacks",
  "crossover",
  "whisky",
];

function isExcludedApp(name, bundleId = "", appPath = "") {
  const lowerName = (name || "").toLowerCase();
  const lowerBundle = (bundleId || "").toLowerCase();
  const lowerPath = (appPath || "").toLowerCase();

  // Keep Apple Chess / Games if explicitly a game, exclude other Apple system tools
  if (lowerBundle === "com.apple.chess" || lowerBundle === "com.apple.games") {
    return false;
  }

  if (lowerPath.startsWith("/system/applications/utilities")) return true;
  if (lowerPath.includes("/applications/utilities")) return true;

  if (EXCLUDED_BUNDLE_PREFIXES.some((p) => lowerBundle.startsWith(p))) {
    return true;
  }
  if (EXCLUDED_KEYWORDS.some((kw) => lowerName.includes(kw))) {
    return true;
  }
  return false;
}

function classifyApp(name, categoryType = "", source = "") {
  const lowerName = (name || "").toLowerCase();
  const lowerCat = (categoryType || "").toLowerCase();

  if (
    source === "steam" ||
    source === "epic" ||
    source === "riot" ||
    lowerCat.includes("public.app-category.games") ||
    lowerCat.endsWith("-games") ||
    KNOWN_GAME_KEYWORDS.some((kw) => lowerName.includes(kw))
  ) {
    return "game";
  }
  if (LAUNCHER_KEYWORDS.some((kw) => lowerName.includes(kw))) {
    return "launcher";
  }
  return "app";
}

const iconCache = new Map();

async function extractMacIcnsDataUrl(appPath, iconFileName) {
  if (!appPath) return null;
  if (iconCache.has(appPath)) return iconCache.get(appPath);

  try {
    const resDir = path.join(appPath, "Contents", "Resources");
    if (!fs.existsSync(resDir)) return null;

    let icnsPath = null;
    if (iconFileName) {
      const normalized = iconFileName.endsWith(".icns")
        ? iconFileName
        : `${iconFileName}.icns`;
      const candidate = path.join(resDir, normalized);
      if (fs.existsSync(candidate)) icnsPath = candidate;
    }

    if (!icnsPath) {
      const files = fs.readdirSync(resDir);
      const firstIcns = files.find((f) => f.toLowerCase().endsWith(".icns"));
      if (firstIcns) icnsPath = path.join(resDir, firstIcns);
    }

    if (!icnsPath) return null;

    const cacheDir = path.join(os.tmpdir(), "playtrace-app-icons");
    fs.mkdirSync(cacheDir, { recursive: true });
    const safeName = Buffer.from(appPath).toString("base64url").slice(0, 40);
    const outPng = path.join(cacheDir, `${safeName}_256.png`);

    if (!fs.existsSync(outPng)) {
      await execFileAsync(
        "sips",
        ["-Z", "256", "-s", "format", "png", icnsPath, "--out", outPng],
        { timeout: 3000 },
      );
    }

    const dataUrl = readImageAsDataUrl(outPng);
    if (dataUrl) {
      iconCache.set(appPath, dataUrl);
      return dataUrl;
    }
  } catch {
    // Ignore icon extraction errors
  }
  return null;
}

async function extractIconDataUrl(targetPath, iconFileName = "") {
  if (!targetPath) return null;
  if (iconCache.has(targetPath)) return iconCache.get(targetPath);

  // On macOS, avoid Electron's app.getFileIcon (causes SIGTRAP in NSImage/UTType on macOS 27.3)
  if (process.platform === "darwin") {
    if (targetPath.endsWith(".app")) {
      return await extractMacIcnsDataUrl(targetPath, iconFileName);
    }
    return null;
  }

  try {
    if (!fs.existsSync(targetPath)) return null;
    const img = await app.getFileIcon(targetPath, { size: "large" });
    if (img && !img.isEmpty()) {
      const dataUrl = img
        .resize({ width: 256, height: 256, quality: "best" })
        .toDataURL();
      iconCache.set(targetPath, dataUrl);
      return dataUrl;
    }
  } catch {
    // Ignore icon extraction errors
  }
  return null;
}

function readImageAsDataUrl(filePath) {
  try {
    if (!filePath || !fs.existsSync(filePath)) return null;
    const ext = path.extname(filePath).toLowerCase();
    const mime =
      ext === ".jpg" || ext === ".jpeg"
        ? "image/jpeg"
        : ext === ".png"
          ? "image/png"
          : null;
    if (!mime) return null;
    const buf = fs.readFileSync(filePath);
    return `data:${mime};base64,${buf.toString("base64")}`;
  } catch {
    return null;
  }
}

function parseAcfValue(text, key) {
  const re = new RegExp(`"${key}"\\s+"([^"]*)"`, "i");
  const m = text.match(re);
  return m ? m[1] : "";
}

async function scanSteamManifests(steamAppsDir, results) {
  if (!steamAppsDir || !fs.existsSync(steamAppsDir)) return;
  let entries = [];
  try {
    entries = fs.readdirSync(steamAppsDir);
  } catch {
    return;
  }

  const steamRoot = path.dirname(steamAppsDir);
  const libCacheDir = path.join(steamRoot, "appcache", "librarycache");

  for (const file of entries) {
    if (!file.startsWith("appmanifest_") || !file.endsWith(".acf")) continue;
    try {
      const raw = fs.readFileSync(path.join(steamAppsDir, file), "utf8");
      const appId = parseAcfValue(raw, "appid");
      const name = parseAcfValue(raw, "name");
      const installDir = parseAcfValue(raw, "installdir");

      if (!name) continue;
      const lower = name.toLowerCase();
      if (
        lower.includes("steamworks") ||
        lower.includes("proton") ||
        lower.includes("steam linux runtime") ||
        lower.includes("redistributable")
      ) {
        continue;
      }

      const gameFolder = installDir
        ? path.join(steamAppsDir, "common", installDir)
        : steamAppsDir;

      let icon = null;
      // Check for .app or .exe inside gameFolder first (higher resolution than Steam 32px _icon.jpg)
      let executable = installDir || name;
      let execPath = gameFolder;
      if (fs.existsSync(gameFolder)) {
        try {
          const children = fs.readdirSync(gameFolder);
          const appBundle = children.find((c) => c.endsWith(".app"));
          const exeFile = children.find(
            (c) =>
              c.toLowerCase().endsWith(".exe") &&
              !c.toLowerCase().includes("unins") &&
              !c.toLowerCase().includes("crash"),
          );
          if (appBundle) {
            execPath = path.join(gameFolder, appBundle);
            executable = appBundle;
          } else if (exeFile) {
            execPath = path.join(gameFolder, exeFile);
            executable = exeFile;
          }
        } catch {
          // ignore
        }
      }

      icon = await extractIconDataUrl(execPath);

      if (!icon) {
        // Fallback to Steam library cache assets (prefer larger artwork over 32px _icon.jpg)
        const cacheCandidates = [
          path.join(libCacheDir, `${appId}_logo.png`),
          path.join(libCacheDir, `${appId}_header.jpg`),
          path.join(libCacheDir, appId, "library_600x900.jpg"),
          path.join(libCacheDir, `${appId}_icon.jpg`),
          path.join(libCacheDir, appId, "icon.jpg"),
        ];
        for (const candidate of cacheCandidates) {
          icon = readImageAsDataUrl(candidate);
          if (icon) break;
        }
      }

      results.push({
        id: `steam:${appId || name}`,
        name,
        executable,
        path: execPath,
        source: "steam",
        category: "game",
        icon,
      });
    } catch {
      // skip invalid manifest
    }
  }
}

async function readMacPlist(appPath) {
  const plistPath = path.join(appPath, "Contents", "Info.plist");
  if (!fs.existsSync(plistPath)) return null;
  try {
    const { stdout } = await execFileAsync(
      "plutil",
      ["-convert", "json", "-o", "-", plistPath],
      { timeout: 1500 },
    );
    return JSON.parse(stdout);
  } catch {
    return null;
  }
}

async function discoverMacApps() {
  const apps = [];
  const searchDirs = [
    "/Applications",
    path.join(os.homedir(), "Applications"),
    "/System/Applications",
  ];

  for (const dir of searchDirs) {
    if (!fs.existsSync(dir)) continue;
    let items = [];
    try {
      items = fs.readdirSync(dir);
    } catch {
      continue;
    }

    for (const item of items) {
      if (!item.endsWith(".app")) continue;
      const fullPath = path.join(dir, item);
      const plist = await readMacPlist(fullPath);

      const displayName =
        plist?.CFBundleDisplayName ||
        plist?.CFBundleName ||
        item.replace(/\.app$/i, "");
      const bundleId = plist?.CFBundleIdentifier || "";
      const categoryType = plist?.LSApplicationCategoryType || "";
      const executable = plist?.CFBundleExecutable || item;

      // In /System/Applications, ONLY keep real games (like Chess / Games)
      if (dir === "/System/Applications") {
        const cat = categoryType.toLowerCase();
        if (!cat.includes("games") && bundleId !== "com.apple.Chess") {
          continue;
        }
      }

      if (isExcludedApp(displayName, bundleId, fullPath)) {
        continue;
      }

      const category = classifyApp(displayName, categoryType, "macos");
      const iconFile =
        plist?.CFBundleIconFile || plist?.CFBundleIconName || "";
      const icon = await extractIconDataUrl(fullPath, String(iconFile));

      apps.push({
        id: bundleId || fullPath,
        name: String(displayName).trim(),
        executable: String(executable),
        path: fullPath,
        source: "macos",
        category,
        icon,
      });
    }
  }

  // Scan macOS Steam library
  await scanSteamManifests(
    path.join(os.homedir(), "Library", "Application Support", "Steam", "steamapps"),
    apps,
  );

  return apps;
}

async function discoverWindowsApps() {
  const apps = [];

  // 1. Steam library folders
  const steamCandidates = [
    "C:\\Program Files (x86)\\Steam",
    "C:\\Program Files\\Steam",
    path.join(os.homedir(), "Steam"),
  ];
  for (const steamRoot of steamCandidates) {
    const vdfPath = path.join(steamRoot, "steamapps", "libraryfolders.vdf");
    await scanSteamManifests(path.join(steamRoot, "steamapps"), apps);
    if (fs.existsSync(vdfPath)) {
      try {
        const vdf = fs.readFileSync(vdfPath, "utf8");
        const matches = [...vdf.matchAll(/"path"\s+"([^"]+)"/gi)];
        for (const m of matches) {
          const libDir = m[1].replace(/\\\\/g, "\\");
          await scanSteamManifests(path.join(libDir, "steamapps"), apps);
        }
      } catch {
        // ignore
      }
    }
  }

  // 2. Epic Games manifests
  const epicDir = "C:\\ProgramData\\Epic\\EpicGamesLauncher\\Data\\Manifests";
  if (fs.existsSync(epicDir)) {
    try {
      for (const file of fs.readdirSync(epicDir)) {
        if (!file.endsWith(".item")) continue;
        const data = JSON.parse(
          fs.readFileSync(path.join(epicDir, file), "utf8"),
        );
        if (!data?.DisplayName || !data?.InstallLocation) continue;
        const exe = data.LaunchExecutable || data.DisplayName;
        const fullExe = path.join(data.InstallLocation, exe);
        const icon = await extractIconDataUrl(fullExe);
        apps.push({
          id: `epic:${data.AppName || data.DisplayName}`,
          name: data.DisplayName,
          executable: path.basename(exe),
          path: fullExe,
          source: "epic",
          category: "game",
          icon,
        });
      }
    } catch {
      // ignore
    }
  }

  // 3. Riot Games installs
  const riotInstallsPath =
    "C:\\ProgramData\\Riot Games\\RiotClientInstalls.json";
  if (fs.existsSync(riotInstallsPath)) {
    try {
      const riotJson = JSON.parse(fs.readFileSync(riotInstallsPath, "utf8"));
      const associated = riotJson?.associated_client || {};
      for (const [gamePath] of Object.entries(associated)) {
        const cleanDir = gamePath.replace(/\//g, "\\");
        const baseName = path.basename(cleanDir);
        if (!baseName) continue;
        const icon = await extractIconDataUrl(cleanDir);
        apps.push({
          id: `riot:${baseName}`,
          name: baseName,
          executable: baseName,
          path: cleanDir,
          source: "riot",
          category: "game",
          icon,
        });
      }
    } catch {
      // ignore
    }
  }

  // 4. Start Menu .lnk shortcuts
  const startMenuDirs = [
    "C:\\ProgramData\\Microsoft\\Windows\\Start Menu\\Programs",
    path.join(
      process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming"),
      "Microsoft",
      "Windows",
      "Start Menu",
      "Programs",
    ),
  ];

  const walkShortcuts = async (dir, depth = 0) => {
    if (depth > 2 || !fs.existsSync(dir)) return;
    let entries = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        await walkShortcuts(full, depth + 1);
        continue;
      }
      if (!entry.name.toLowerCase().endsWith(".lnk")) continue;
      try {
        const link = shell.readShortcutLink(full);
        const target = link?.target;
        if (!target || !target.toLowerCase().endsWith(".exe")) continue;
        const displayName = entry.name.replace(/\.lnk$/i, "");
        if (isExcludedApp(displayName, "", target)) continue;

        const category = classifyApp(displayName, "", "windows");
        const icon = await extractIconDataUrl(link.icon || target);

        apps.push({
          id: `win:${target.toLowerCase()}`,
          name: displayName,
          executable: path.basename(target),
          path: target,
          source: "windows",
          category,
          icon,
        });
      } catch {
        // skip unreadable shortcut
      }
    }
  };

  for (const dir of startMenuDirs) {
    await walkShortcuts(dir);
  }

  // 5. Microsoft Store / UWP (MSIX) games & apps
  await discoverWindowsUwpApps(apps);

  return apps;
}

function resolveUwpLogoPath(installLocation, relativeLogo) {
  if (!installLocation || !relativeLogo) return null;
  const normalizedRel = String(relativeLogo).replace(/\//g, "\\");
  const candidate = path.join(installLocation, normalizedRel);
  const dir = path.dirname(candidate);
  const ext = path.extname(candidate);
  const baseName = path.basename(candidate, ext);
  const lowerBase = baseName.toLowerCase().replace(/\.scale-\d+$|\.scaled-\d+$/, "");

  const pickBestVariant = () => {
    if (!fs.existsSync(dir)) return null;
    let files = [];
    try {
      files = fs.readdirSync(dir);
    } catch {
      return null;
    }

    const matches = files.filter((file) => {
      const fExt = path.extname(file).toLowerCase();
      if (fExt !== ".png" && fExt !== ".jpg" && fExt !== ".jpeg") return false;
      const lower = file.toLowerCase();
      if (
        !lower.startsWith(lowerBase) ||
        lower.includes("contrast-black") ||
        lower.includes("contrast-white") ||
        lower.includes("altform-lightunplated")
      ) {
        return false;
      }
      return true;
    });

    if (matches.length === 0) return null;

    const scoreFile = (file) => {
      const lower = file.toLowerCase();
      const targetMatch = lower.match(/targetsize-(\d+)/);
      if (targetMatch) {
        const size = Number(targetMatch[1]);
        const unplatedBonus = lower.includes("altform-unplated") ? 5 : 0;
        // Prefer 256px (or largest below/closest to 256)
        const distScore = size <= 256 ? 1000 + size : 1000 - (size - 256);
        return distScore + unplatedBonus;
      }
      const scaleMatch = lower.match(/scaled?-(\d+)/);
      if (scaleMatch) {
        return 500 + Number(scaleMatch[1]);
      }
      return 100;
    };

    matches.sort((a, b) => scoreFile(b) - scoreFile(a));
    return path.join(dir, matches[0]);
  };

  return pickBestVariant() || (fs.existsSync(candidate) ? candidate : null);
}

async function discoverWindowsUwpApps(apps) {
  const psScript = `
$ErrorActionPreference = 'SilentlyContinue'
$startApps = Get-StartApps
$pkgs = Get-AppxPackage | Where-Object { $_.InstallLocation -and -not $_.IsFramework }
$items = foreach ($sa in $startApps) {
  if ($sa.AppID -notmatch '!') { continue }
  $parts = $sa.AppID -split '!', 2
  $family = $parts[0]
  $entryId = $parts[1]
  $pkg = $pkgs | Where-Object { $_.PackageFamilyName -eq $family } | Select-Object -First 1
  if (-not $pkg) { continue }
  $manifest = Get-AppxPackageManifest $pkg
  if (-not $manifest) { continue }
  $appNode = @($manifest.Package.Applications.Application) | Where-Object { $_.Id -eq $entryId } | Select-Object -First 1
  if (-not $appNode -or -not $appNode.Executable) { continue }
  [PSCustomObject]@{
    name = $sa.Name
    appId = $sa.AppID
    packageFamilyName = $family
    executable = $appNode.Executable
    installLocation = $pkg.InstallLocation
    logo = $appNode.VisualElements.Square44x44Logo
    largeLogo = $appNode.VisualElements.Square150x150Logo
  }
}
@($items) | ConvertTo-Json -Depth 3 -Compress
`;

  try {
    const { stdout } = await execFileAsync(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-Command", psScript],
      { timeout: 10000, maxBuffer: 4 * 1024 * 1024, windowsHide: true },
    );

    const raw = (stdout || "").trim();
    if (!raw) return;
    const parsed = JSON.parse(raw);
    const list = Array.isArray(parsed) ? parsed : [parsed];

    for (const item of list) {
      const name = String(item?.name || "").trim();
      const appId = String(item?.appId || "").trim();
      const family = String(item?.packageFamilyName || "").trim();
      const exeRel = String(item?.executable || "").trim();
      const installLocation = String(item?.installLocation || "").trim();

      if (!name || !appId || !exeRel || !installLocation) continue;
      if (!exeRel.toLowerCase().endsWith(".exe")) continue;

      const fullExe = path.join(installLocation, exeRel);
      const category = classifyApp(name, "", "windows");
      const lowerFamily = family.toLowerCase();

      if (
        category === "app" &&
        (lowerFamily.startsWith("microsoftwindows.") ||
          lowerFamily.startsWith("microsoft.windows.") ||
          lowerFamily.startsWith("windows."))
      ) {
        continue;
      }

      if (isExcludedApp(name, family, fullExe)) continue;

      const logoPath =
        resolveUwpLogoPath(installLocation, item.logo) ||
        resolveUwpLogoPath(installLocation, item.largeLogo);
      const icon =
        (logoPath && readImageAsDataUrl(logoPath)) ||
        (await extractIconDataUrl(fullExe));

      apps.push({
        id: `uwp:${appId}`,
        name,
        executable: path.basename(exeRel),
        path: fullExe,
        source: "windows",
        category,
        icon,
      });
    }
  } catch {
    // Gracefully skip UWP discovery if PowerShell is unavailable or restricted
  }
}

function dedupeAndSortApps(list) {
  const byKey = new Map();
  const rank = { game: 0, launcher: 1, app: 2 };

  for (const item of list) {
    const key = item.name.toLowerCase().trim();
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, item);
      continue;
    }
    // Prefer game-tagged entry or entry that has an extracted icon
    const existingRank = rank[existing.category] ?? 2;
    const nextRank = rank[item.category] ?? 2;
    if (nextRank < existingRank || (!existing.icon && item.icon)) {
      byKey.set(key, item);
    }
  }

  return Array.from(byKey.values()).sort((a, b) => {
    const ra = rank[a.category] ?? 2;
    const rb = rank[b.category] ?? 2;
    if (ra !== rb) return ra - rb;
    return a.name.localeCompare(b.name);
  });
}

async function discoverInstalledApps() {
  const raw =
    process.platform === "darwin"
      ? await discoverMacApps()
      : process.platform === "win32"
        ? await discoverWindowsApps()
        : [];
  return dedupeAndSortApps(raw);
}

async function pickCustomApp(mainWindow) {
  const isMac = process.platform === "darwin";
  const result = await dialog.showOpenDialog(mainWindow || undefined, {
    title: "Select Game or Application to Record",
    properties: ["openFile"],
    filters: isMac
      ? [{ name: "Applications", extensions: ["app"] }]
      : [{ name: "Executables", extensions: ["exe"] }],
  });

  if (result.canceled || !result.filePaths?.[0]) return null;

  const selectedPath = result.filePaths[0];
  let name = path.basename(selectedPath).replace(/\.(app|exe)$/i, "");
  let executable = path.basename(selectedPath);

  let iconFile = "";

  if (isMac && selectedPath.endsWith(".app")) {
    const plist = await readMacPlist(selectedPath);
    if (plist?.CFBundleDisplayName || plist?.CFBundleName) {
      name = plist.CFBundleDisplayName || plist.CFBundleName;
    }
    if (plist?.CFBundleExecutable) {
      executable = plist.CFBundleExecutable;
    }
    iconFile = String(plist?.CFBundleIconFile || plist?.CFBundleIconName || "");
  }

  const icon = await extractIconDataUrl(selectedPath, iconFile);
  return {
    id: `custom:${selectedPath.toLowerCase()}`,
    name: String(name).trim(),
    executable: String(executable),
    path: selectedPath,
    source: "custom",
    category: "game",
    icon,
  };
}

/**
 * Resolve native OS logos for arbitrary apps or recorded games by path, id, or name
 * without filtering out non-game apps (browsers, launchers, editors, etc.).
 */
async function resolveAppIcons(targets = []) {
  const result = {};
  const list = Array.isArray(targets) ? targets : [];
  if (list.length === 0) return result;

  // Build lookup index of installed bundles/shortcuts (including non-game apps)
  const localCatalog = new Map();
  if (process.platform === "darwin") {
    const macDirs = [
      "/Applications",
      path.join(os.homedir(), "Applications"),
      "/System/Applications",
    ];
    for (const dir of macDirs) {
      if (!fs.existsSync(dir)) continue;
      let items = [];
      try {
        items = fs.readdirSync(dir);
      } catch {
        continue;
      }
      for (const item of items) {
        if (!item.endsWith(".app")) continue;
        const fullPath = path.join(dir, item);
        const rawSlug = item.replace(/\.app$/i, "").toLowerCase();
        localCatalog.set(rawSlug, { fullPath });
      }
    }
  }

  const installed = await discoverInstalledApps();
  for (const appItem of installed) {
    if (!appItem.icon) continue;
    if (appItem.id) result[appItem.id] = appItem.icon;
    if (appItem.name) result[appItem.name.toLowerCase()] = appItem.icon;
    if (appItem.executable) {
      result[appItem.executable.toLowerCase()] = appItem.icon;
    }
  }

  for (const target of list) {
    if (!target || typeof target !== "object") continue;
    const tId = typeof target.id === "string" ? target.id : "";
    const tName = typeof target.name === "string" ? target.name.trim() : "";
    const tPath = typeof target.path === "string" ? target.path.trim() : "";
    const nameKey = tName.toLowerCase();

    if ((tId && result[tId]) || (nameKey && result[nameKey])) {
      continue;
    }

    let extracted = null;

    if (tPath && fs.existsSync(tPath)) {
      let iconFile = "";
      if (process.platform === "darwin" && tPath.endsWith(".app")) {
        const plist = await readMacPlist(tPath);
        iconFile = String(
          plist?.CFBundleIconFile || plist?.CFBundleIconName || "",
        );
      }
      extracted = await extractIconDataUrl(tPath, iconFile);
    }

    if (!extracted && nameKey && process.platform === "darwin") {
      const candidate =
        localCatalog.get(nameKey) ||
        Array.from(localCatalog.entries()).find(
          ([slug]) => slug.includes(nameKey) || nameKey.includes(slug),
        )?.[1];
      if (candidate?.fullPath) {
        const plist = await readMacPlist(candidate.fullPath);
        const iconFile = String(
          plist?.CFBundleIconFile || plist?.CFBundleIconName || "",
        );
        extracted = await extractIconDataUrl(candidate.fullPath, iconFile);
      }
    }

    if (extracted) {
      if (tId) result[tId] = extracted;
      if (nameKey) result[nameKey] = extracted;
      if (tPath) result[tPath.toLowerCase()] = extracted;
    }
  }

  return result;
}

module.exports = {
  discoverInstalledApps,
  pickCustomApp,
  resolveAppIcons,
};
