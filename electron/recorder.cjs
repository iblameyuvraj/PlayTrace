const { execFile, spawn } = require("child_process");
const crypto = require("crypto");
const { systemPreferences } = require("electron");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { promisify } = require("util");
const { resolveBundledFfmpeg, sha256File } = require("./ffmpegResolver.cjs");

const execFileAsync = promisify(execFile);

const MIN_FREE_DISK_GB = 10;
const STALL_TIMEOUT_MS = 10000;
const SLOW_SPEED_TIMEOUT_MS = 15000;
const STOP_GRACE_MS = 5000;
const MAX_RESTARTS_IN_WINDOW = 3;
const RESTART_WINDOW_MS = 5 * 60 * 1000;

const BITRATE_KBPS_MAP = {
  "720p30": 3000,
  "720p60": 4000,
  "1080p30": 5000,
  "1080p60": 6000,
};

const RESOLUTION_MAP = {
  "720p": { width: 1280, height: 720 },
  "1080p": { width: 1920, height: 1080 },
};

function createWin32ProcessCpuReader() {
  if (process.platform !== "win32") return null;
  try {
    const koffi = require("koffi");
    const kernel32 = koffi.load("kernel32.dll");
    const FILETIME = koffi.struct("PT_FILETIME", {
      dwLowDateTime: "uint32_t",
      dwHighDateTime: "uint32_t",
    });
    const OpenProcess = kernel32.func(
      "void *__stdcall OpenProcess(uint32_t access, bool inherit, uint32_t pid)",
    );
    const GetProcessTimes = kernel32.func(
      "bool __stdcall GetProcessTimes(void *hProc, _Out_ PT_FILETIME *creation, _Out_ PT_FILETIME *exit, _Out_ PT_FILETIME *kernel, _Out_ PT_FILETIME *user)",
    );
    const CloseHandle = kernel32.func("bool __stdcall CloseHandle(void *h)");
    const PROCESS_QUERY_LIMITED_INFORMATION = 0x1000;

    const ftToMs = (ft) => {
      const val = (BigInt(ft.dwHighDateTime) << 32n) | BigInt(ft.dwLowDateTime);
      return Number(val / 10000n);
    };

    return (pid) => {
      if (!pid) return null;
      const hProc = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid);
      if (!hProc) return null;
      try {
        const creation = {};
        const exit = {};
        const kernel = {};
        const user = {};
        if (!GetProcessTimes(hProc, creation, exit, kernel, user)) return null;
        return ftToMs(kernel) + ftToMs(user);
      } finally {
        CloseHandle(hProc);
      }
    };
  } catch {
    return null;
  }
}

const win32ReadProcessCpuMs = createWin32ProcessCpuReader();

async function readMacProcessCpuPct(pid, cores) {
  if (!pid || process.platform !== "darwin") return 0;
  try {
    const { stdout } = await execFileAsync(
      "ps",
      ["-o", "%cpu=", "-p", String(pid)],
      { timeout: 1000 },
    );
    const raw = parseFloat(String(stdout || "").trim());
    if (!Number.isFinite(raw) || raw < 0) return 0;
    return Math.min(100, raw / Math.max(1, cores));
  } catch {
    return 0;
  }
}

async function detectMacScreenDeviceIndex(ffmpegPath, monitorIdx = 0) {
  const parseStderr = (text) => {
    const screens = [];
    const lines = String(text || "").split(/\r?\n/);
    let inVideo = false;
    for (const line of lines) {
      if (line.includes("AVFoundation video devices:")) {
        inVideo = true;
        continue;
      }
      if (line.includes("AVFoundation audio devices:")) {
        inVideo = false;
        continue;
      }
      if (!inVideo) continue;
      const m = line.match(/\[(\d+)\]\s+Capture screen\s+(\d+)/i);
      if (m) {
        screens.push({ avIndex: Number(m[1]), screenNum: Number(m[2]) });
      }
    }
    const exact = screens.find((s) => s.screenNum === monitorIdx);
    if (exact) return exact.avIndex;
    if (screens.length > 0) return screens[0].avIndex;
    return null;
  };

  try {
    await execFileAsync(
      ffmpegPath,
      ["-hide_banner", "-f", "avfoundation", "-list_devices", "true", "-i", ""],
      { timeout: 3000 },
    );
  } catch (err) {
    const found = parseStderr(err?.stderr || err?.stdout || "");
    if (found != null) return found;
  }
  return 1;
}

function buildMacCaptureArgs({
  encoder,
  screenIdx,
  width,
  height,
  fps,
  bitrateKbps,
}) {
  const keyint = fps * 2;
  const maxrateKbps = bitrateKbps;
  const bufsizeKbps = bitrateKbps * 2;
  const pixFmt = encoder === "libx264" ? "yuv420p" : "nv12";

  const inputArgs = [
    "-f",
    "avfoundation",
    "-pixel_format",
    "nv12",
    "-capture_cursor",
    "1",
    "-framerate",
    String(fps),
    "-i",
    `${screenIdx}:none`,
  ];

  const vfArgs = [
    "-vf",
    `scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2,format=${pixFmt},fps=${fps}`,
  ];

  let encoderArgs;
  if (encoder === "h264_videotoolbox") {
    encoderArgs = [
      "-c:v",
      "h264_videotoolbox",
      "-b:v",
      `${bitrateKbps}k`,
      "-maxrate",
      `${maxrateKbps}k`,
      "-bufsize",
      `${bufsizeKbps}k`,
      "-g",
      String(keyint),
    ];
  } else if (encoder === "libx264") {
    encoderArgs = [
      "-c:v",
      "libx264",
      "-preset",
      "ultrafast",
      "-threads",
      "2",
      "-b:v",
      `${bitrateKbps}k`,
      "-maxrate",
      `${maxrateKbps}k`,
      "-bufsize",
      `${bufsizeKbps}k`,
      "-g",
      String(keyint),
    ];
  } else {
    throw new Error(`Unsupported macOS encoder: ${encoder}`);
  }

  return { inputArgs, vfArgs, encoderArgs };
}

const DEFAULT_SETTINGS = {
  resolution: "1080p",
  fps: 60,
  chunkMinutes: 5,
  maxBufferGb: 30,
  pauseUploadsWhileGaming: true,
  allowSoftwareFallback: false,
};

function slugifyGameName(name) {
  const slug = String(name || "game")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "game";
}

function pad2(n) {
  return String(n).padStart(2, "0");
}

function getDateStamp(date = new Date()) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

function getTimeStamp(date = new Date()) {
  return `${pad2(date.getHours())}${pad2(date.getMinutes())}${pad2(date.getSeconds())}`;
}

function getBitrateKbps(resolution, fps) {
  return BITRATE_KBPS_MAP[`${resolution}${fps}`] || 6000;
}

function buildFilterAndEncoderArgs({
  encoder,
  captureMode,
  hwnd,
  monitorIdx = 0,
  width,
  height,
  fps,
  bitrateKbps,
  allowDisplayBorder = true,
}) {
  const keyint = fps * 2;
  const maxrateKbps = bitrateKbps;
  const bufsizeKbps = bitrateKbps * 2;

  let sourceFilter;
  if (captureMode === "ddagrab") {
    sourceFilter = `ddagrab=output_idx=${monitorIdx}:framerate=${fps}:draw_mouse=1`;
  } else {
    const target = hwnd
      ? `hwnd=${hwnd}`
      : `monitor_idx=${monitorIdx}`;
    const borderOpt = allowDisplayBorder ? ":display_border=false" : "";
    sourceFilter = `gfxcapture=${target}:max_framerate=${fps}:width=${width}:height=${height}:resize_mode=scale_aspect${borderOpt}`;
  }

  let filterChain;
  let encoderArgs;

  switch (encoder) {
    case "h264_nvenc":
      filterChain =
        captureMode === "ddagrab"
          ? `${sourceFilter},hwdownload,format=bgra,scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2,format=yuv420p,fps=${fps}[v]`
          : `${sourceFilter},fps=${fps}[v]`;
      encoderArgs = [
        "-c:v",
        "h264_nvenc",
        "-preset",
        "p4",
        "-b:v",
        `${bitrateKbps}k`,
        "-maxrate",
        `${maxrateKbps}k`,
        "-bufsize",
        `${bufsizeKbps}k`,
        "-g",
        String(keyint),
      ];
      break;
    case "h264_amf":
      filterChain =
        captureMode === "ddagrab"
          ? `${sourceFilter},hwdownload,format=bgra,scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2,format=yuv420p,fps=${fps}[v]`
          : `${sourceFilter},fps=${fps}[v]`;
      encoderArgs = [
        "-c:v",
        "h264_amf",
        "-quality",
        "balanced",
        "-usage",
        "transcoding",
        "-rc",
        "cbr",
        "-b:v",
        `${bitrateKbps}k`,
        "-maxrate",
        `${maxrateKbps}k`,
        "-bufsize",
        `${bufsizeKbps}k`,
        "-g",
        String(keyint),
      ];
      break;
    case "h264_qsv":
      // Phase 0 verified on Intel UHD Graphics: d3d11 -> hwmap=derive_device=qsv,format=qsv
      filterChain =
        captureMode === "ddagrab"
          ? `${sourceFilter},hwdownload,format=bgra,scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2,format=nv12,hwupload=extra_hw_frames=64,fps=${fps}[v]`
          : `${sourceFilter},fps=${fps},hwmap=derive_device=qsv,format=qsv[v]`;
      encoderArgs = [
        "-c:v",
        "h264_qsv",
        "-b:v",
        `${bitrateKbps}k`,
        "-maxrate",
        `${maxrateKbps}k`,
        "-bufsize",
        `${bufsizeKbps}k`,
        "-g",
        String(keyint),
      ];
      break;
    case "libx264":
      filterChain =
        captureMode === "ddagrab"
          ? `${sourceFilter},hwdownload,format=bgra,scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2,format=yuv420p,fps=${fps}[v]`
          : `${sourceFilter},hwdownload,format=bgra,format=yuv420p,fps=${fps}[v]`;
      encoderArgs = [
        "-c:v",
        "libx264",
        "-preset",
        "ultrafast",
        "-threads",
        "2",
        "-b:v",
        `${bitrateKbps}k`,
        "-maxrate",
        `${maxrateKbps}k`,
        "-bufsize",
        `${bufsizeKbps}k`,
        "-g",
        String(keyint),
      ];
      break;
    case "h264_mf":
      filterChain =
        captureMode === "ddagrab"
          ? `${sourceFilter},hwdownload,format=bgra,scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2,format=nv12,fps=${fps}[v]`
          : `${sourceFilter},hwdownload,format=bgra,format=nv12,fps=${fps}[v]`;
      encoderArgs = [
        "-c:v",
        "h264_mf",
        "-rate_control",
        "cbr",
        "-b:v",
        `${bitrateKbps}k`,
        "-maxrate",
        `${maxrateKbps}k`,
        "-bufsize",
        `${bufsizeKbps}k`,
        "-g",
        String(keyint),
      ];
      break;
    default:
      throw new Error(`Unsupported encoder: ${encoder}`);
  }

  return { filterChain, encoderArgs };
}

class PlayTraceRecorder {
  constructor({ userDataDir, getBufferRoot, getFreshHwnd, logger, onStatusChange }) {
    this.userDataDir = userDataDir;
    this.getBufferRoot = getBufferRoot;
    this.getFreshHwnd = getFreshHwnd || null;
    this.logger = logger || null;
    this.onStatusChange = onStatusChange;

    this.settings = { ...DEFAULT_SETTINGS };
    this.encoderCachePath = path.join(userDataDir, "encoder_cache.json");
    this.probeResult = null;
    this.ffmpegInfo = null;

    this.state = "idle"; // idle | probing | recording | stopping | error
    this.activeSession = null;
    this.proc = null;
    this.isStarting = false;
    this.abortStartRequested = false;
    this.exitPromise = null;
    this.segmentBuffer = "";
    this.stderrBuffer = "";
    this.stderrRecentLines = [];
    this.lastError = null;
    this.alert = null;
    this.lowerProfileHint = false;
    this.restartTimestamps = [];
    this.stoppingManual = false;
    this.activeFilePath = null;
    this.activeFileSize = 0;
    this.lastGrowthAt = 0;
    this.slowSpeedSince = null;
    this.currentSpeed = null;
    this.liveFps = 0;
    this.elapsedSec = 0;
    this.healthTimer = null;
    this.cpuTimer = null;
    this.lastSysCpu = null;
    this.lastProcCpu = null;
    this.systemCpuPct = 0;
    this.recorderCpuPct = 0;
    this.cpuSamples = [];

    this.loadEncoderCache();
    this.startCpuSampler();
  }

  updateSettings(patch) {
    const next = { ...this.settings, ...patch };
    next.resolution = next.resolution === "720p" ? "720p" : "1080p";
    next.fps = Number(next.fps) === 30 ? 30 : 60;
    next.chunkMinutes = Number(next.chunkMinutes) === 10 ? 10 : 5;
    next.maxBufferGb = Math.max(10, Math.min(200, Number(next.maxBufferGb) || 30));
    next.pauseUploadsWhileGaming =
      typeof next.pauseUploadsWhileGaming === "boolean"
        ? next.pauseUploadsWhileGaming
        : true;
    next.allowSoftwareFallback = Boolean(next.allowSoftwareFallback);
    this.settings = next;
    this.emitStatus();
    return this.settings;
  }

  loadEncoderCache() {
    try {
      if (!fs.existsSync(this.encoderCachePath)) return;
      const raw = JSON.parse(fs.readFileSync(this.encoderCachePath, "utf8"));
      if (raw && raw.encoder) {
        this.probeResult = raw;
      }
    } catch {
      // ignore corrupt cache
    }
  }

  saveEncoderCache(result) {
    this.probeResult = result;
    try {
      fs.writeFileSync(
        this.encoderCachePath,
        JSON.stringify(result, null, 2),
        "utf8",
      );
    } catch {
      // ignore
    }
  }

  getFfmpeg() {
    if (!this.ffmpegInfo || !this.ffmpegInfo.ok) {
      this.ffmpegInfo = resolveBundledFfmpeg();
    }
    return this.ffmpegInfo;
  }

  async getDriverFingerprint() {
    if (process.platform === "darwin") {
      return `darwin-${process.arch}-${os.release()}`;
    }
    if (process.platform !== "win32") return process.platform;
    try {
      const { stdout } = await execFileAsync(
        "powershell.exe",
        [
          "-NoProfile",
          "-NonInteractive",
          "-Command",
          "Get-CimInstance Win32_VideoController | ForEach-Object { \"$($_.Name)|$($_.DriverVersion)\" } | Out-String",
        ],
        { timeout: 4000, windowsHide: true },
      );
      return stdout.trim() || "unknown-gpu";
    } catch {
      return "unknown-gpu";
    }
  }

  async probeEncoders({ force = false } = {}) {
    if (process.platform !== "win32" && process.platform !== "darwin") {
      return {
        ok: false,
        encoder: null,
        error: `Unsupported capture platform: ${process.platform}`,
      };
    }

    const ff = this.getFfmpeg();
    if (!ff.ok) {
      this.lastError = ff.error;
      this.emitStatus();
      return { ok: false, encoder: null, error: ff.error };
    }

    if (process.platform === "darwin") {
      try {
        const perm = systemPreferences?.getMediaAccessStatus?.("screen");
        if (perm === "denied" || perm === "restricted") {
          const msg =
            "macOS Screen Recording permission is denied. Enable PlayTrace/Electron in System Settings -> Privacy & Security -> Screen Recording.";
          this.lastError = msg;
          this.alert = msg;
          this.emitStatus();
          return { ok: false, encoder: null, error: msg };
        }
      } catch {
        // ignore if unsupported in current environment
      }
    }

    const gpuFingerprint = await this.getDriverFingerprint();
    if (
      !force &&
      this.probeResult &&
      this.probeResult.ffmpegSha256 === ff.ffmpegSha256 &&
      this.probeResult.gpuFingerprint === gpuFingerprint &&
      this.probeResult.encoder &&
      (this.probeResult.encoder !== "libx264" || this.settings.allowSoftwareFallback)
    ) {
      return this.probeResult;
    }

    this.state = this.proc ? this.state : "probing";
    this.emitStatus();

    const isMac = process.platform === "darwin";
    const hwCandidates = isMac
      ? ["h264_videotoolbox"]
      : ["h264_nvenc", "h264_amf", "h264_qsv", "h264_mf"];

    const macScreenIdx = isMac
      ? await detectMacScreenDeviceIndex(ff.ffmpegPath, 0)
      : null;

    const attempts = [];
    const finishProbeSuccess = ({
      encoder,
      captureMode,
      allowDisplayBorder,
    }) => {
      const result = {
        ok: true,
        encoder,
        captureMode,
        allowDisplayBorder,
        macScreenIdx,
        ffmpegVersion: ff.version,
        ffmpegSha256: ff.ffmpegSha256,
        gpuFingerprint,
        probedAt: new Date().toISOString(),
        attempts,
      };
      this.saveEncoderCache(result);
      this.lastError = null;
      this.alert = null;
      this.logger?.success("FFMPEG", `Encoder probe selected: ${encoder}`, {
        encoder,
        captureMode: result.captureMode,
        allowDisplayBorder,
        ffmpegVersion: ff.version,
      });
      if (this.state === "probing") this.state = "idle";
      this.emitStatus();
      return result;
    };

    const tryProbe = async ({ encoder, captureMode, allowDisplayBorder }) => {
      const res = await this.runEncoderProbe(
        ff.ffmpegPath,
        encoder,
        macScreenIdx,
        allowDisplayBorder,
        captureMode,
      );
      attempts.push({
        encoder,
        captureMode,
        allowDisplayBorder,
        ok: res.ok,
        ...(res.stderr ? { error: res.stderr } : {}),
      });
      return res.ok;
    };

    if (isMac) {
      for (const encoder of hwCandidates) {
        if (
          await tryProbe({
            encoder,
            captureMode: "avfoundation",
            allowDisplayBorder: true,
          })
        ) {
          return finishProbeSuccess({
            encoder,
            captureMode: "avfoundation",
            allowDisplayBorder: true,
          });
        }
      }
      if (this.settings.allowSoftwareFallback) {
        if (
          await tryProbe({
            encoder: "libx264",
            captureMode: "avfoundation",
            allowDisplayBorder: true,
          })
        ) {
          return finishProbeSuccess({
            encoder: "libx264",
            captureMode: "avfoundation",
            allowDisplayBorder: true,
          });
        }
      }
    } else {
      // 1. Hardware & MediaFoundation encoders with gfxcapture (Win11 borderless -> Win10 border fallback)
      for (const encoder of hwCandidates) {
        if (
          await tryProbe({
            encoder,
            captureMode: "gfxcapture",
            allowDisplayBorder: true,
          })
        ) {
          return finishProbeSuccess({
            encoder,
            captureMode: "gfxcapture",
            allowDisplayBorder: true,
          });
        }
        if (
          await tryProbe({
            encoder,
            captureMode: "gfxcapture",
            allowDisplayBorder: false,
          })
        ) {
          return finishProbeSuccess({
            encoder,
            captureMode: "gfxcapture",
            allowDisplayBorder: false,
          });
        }
      }

      // 2. Fallback to ddagrab if gfxcapture WGC fails on all hardware encoders
      for (const encoder of ["h264_nvenc", "h264_amf", "h264_qsv", "h264_mf"]) {
        if (
          await tryProbe({
            encoder,
            captureMode: "ddagrab",
            allowDisplayBorder: false,
          })
        ) {
          return finishProbeSuccess({
            encoder,
            captureMode: "ddagrab",
            allowDisplayBorder: false,
          });
        }
      }

      // 3. Optional software fallback (or ddagrab libx264) when enabled
      if (this.settings.allowSoftwareFallback) {
        for (const captureMode of ["gfxcapture", "ddagrab"]) {
          if (
            await tryProbe({
              encoder: "libx264",
              captureMode,
              allowDisplayBorder: false,
            })
          ) {
            return finishProbeSuccess({
              encoder: "libx264",
              captureMode,
              allowDisplayBorder: false,
            });
          }
        }
      }
    }

    const error = isMac
      ? "macOS encoder probe failed. Grant Screen Recording access in System Settings -> Privacy & Security -> Screen Recording."
      : this.settings.allowSoftwareFallback
        ? "No working encoder found (tried NVENC, AMF, QSV, MediaFoundation, libx264 across gfxcapture & ddagrab)."
        : "No hardware GPU encoder passed probe (NVENC/AMF/QSV/MediaFoundation). Enable software fallback in Settings if needed.";
    this.lastError = error;
    this.logger?.error("FFMPEG", error, {
      critical: true,
      code: "ENCODER_PROBE_FAILED",
      attempts,
    });
    if (this.state === "probing") this.state = "idle";
    this.emitStatus();
    return {
      ok: false,
      encoder: null,
      error,
      gpuFingerprint,
      attempts,
    };
  }

  runEncoderProbe(
    ffmpegPath,
    encoder,
    macScreenIdx = null,
    allowDisplayBorder = true,
    captureMode = "gfxcapture",
  ) {
    return new Promise((resolve) => {
      let args;
      if (process.platform === "darwin") {
        const screenIdx = macScreenIdx != null ? macScreenIdx : 1;
        const { inputArgs, vfArgs, encoderArgs } = buildMacCaptureArgs({
          encoder,
          screenIdx,
          width: 1280,
          height: 720,
          fps: 30,
          bitrateKbps: 3000,
        });
        args = [
          "-hide_banner",
          "-loglevel",
          "error",
          ...inputArgs,
          "-t",
          "1.5",
          ...vfArgs,
          ...encoderArgs,
          "-f",
          "null",
          "-",
        ];
      } else {
        const { filterChain, encoderArgs } = buildFilterAndEncoderArgs({
          encoder,
          captureMode,
          hwnd: null,
          monitorIdx: 0,
          width: 1280,
          height: 720,
          fps: 30,
          bitrateKbps: 3000,
          allowDisplayBorder,
        });

        args = [
          "-hide_banner",
          "-loglevel",
          "error",
          "-t",
          "2",
          "-filter_complex",
          filterChain,
          "-map",
          "[v]",
          ...encoderArgs,
          "-f",
          "null",
          "-",
        ];
      }

      let settled = false;
      let stderrText = "";
      const done = (ok) => {
        if (settled) return;
        settled = true;
        const cleaned = stderrText.trim().slice(-240);
        resolve({ ok, stderr: ok ? "" : cleaned });
      };

      try {
        const child = spawn(ffmpegPath, args, {
          windowsHide: true,
          stdio: ["ignore", "ignore", "pipe"],
        });
        child.stderr?.on("data", (chunk) => {
          stderrText += chunk.toString("utf8");
          if (stderrText.length > 2048) {
            stderrText = stderrText.slice(-2048);
          }
        });
        const timer = setTimeout(() => {
          try {
            child.kill("SIGKILL");
          } catch {
            // ignore
          }
          stderrText += "\nProbe timed out after 8s.";
          done(false);
        }, 8000);

        child.on("error", (err) => {
          clearTimeout(timer);
          stderrText += `\n${err.message}`;
          done(false);
        });
        child.on("exit", (code) => {
          clearTimeout(timer);
          done(code === 0);
        });
      } catch (err) {
        stderrText = err?.message || "spawn failed";
        done(false);
      }
    });
  }

  getDiskStats() {
    const root = this.getBufferRoot();
    let freeGb = null;
    try {
      const stat = fs.statfsSync(root);
      const blockSize = stat.bsize || 4096;
      freeGb = Number(((stat.bavail * blockSize) / 1024 ** 3).toFixed(2));
    } catch {
      // ignore
    }

    const folderSize = (sub) => {
      const dir = path.join(root, sub);
      if (!fs.existsSync(dir)) return 0;
      let total = 0;
      for (const name of fs.readdirSync(dir)) {
        try {
          const st = fs.statSync(path.join(dir, name));
          if (st.isFile()) total += st.size;
        } catch {
          // ignore
        }
      }
      return total;
    };

    const recordingBytes = folderSize("recording");
    const pendingUploadBytes = folderSize("pending_upload");
    const uploadedBytes = folderSize("uploaded");
    const totalBufferBytes = recordingBytes + pendingUploadBytes + uploadedBytes;

    return {
      root,
      freeGb,
      recordingBytes,
      pendingUploadBytes,
      uploadedBytes,
      totalBufferBytes,
    };
  }

  enforceBufferCap() {
    const stats = this.getDiskStats();
    if (stats.freeGb != null && stats.freeGb < MIN_FREE_DISK_GB) {
      this.alert = `Low disk space (${stats.freeGb} GB free < ${MIN_FREE_DISK_GB} GB limit). Recording stopped.`;
      this.logger?.error("DISK", this.alert, {
        critical: true,
        code: "LOW_DISK_SPACE",
        freeGb: stats.freeGb,
      });
      return { ok: false, reason: this.alert, stats };
    }

    const capBytes = this.settings.maxBufferGb * 1024 ** 3;
    if (stats.totalBufferBytes < capBytes) {
      return { ok: true, stats };
    }

    // Delete ONLY uploaded clips oldest-first; never delete pending_upload!
    const uploadedDir = path.join(stats.root, "uploaded");
    const uploadedFiles = fs.existsSync(uploadedDir)
      ? fs
          .readdirSync(uploadedDir)
          .filter((f) => /\.(mp4|mkv|webm)$/i.test(f))
          .map((f) => {
            const full = path.join(uploadedDir, f);
            const st = fs.statSync(full);
            return { name: f, full, mtime: st.mtimeMs, size: st.size };
          })
          .sort((a, b) => a.mtime - b.mtime)
      : [];

    let totalBytes = stats.totalBufferBytes;
    for (const file of uploadedFiles) {
      if (totalBytes < capBytes) break;
      try {
        fs.unlinkSync(file.full);
        const sidecar = file.full.replace(/\.(mp4|mkv|webm)$/i, ".json");
        if (fs.existsSync(sidecar)) fs.unlinkSync(sidecar);
        totalBytes -= file.size;
      } catch {
        // ignore
      }
    }

    if (totalBytes >= capBytes) {
      this.alert = `Buffer cap reached (${this.settings.maxBufferGb} GB) with no uploaded clips left to prune. Recording stopped.`;
      this.logger?.error("DISK", this.alert, {
        critical: true,
        code: "BUFFER_CAP_FULL",
        maxBufferGb: this.settings.maxBufferGb,
      });
      return { ok: false, reason: this.alert, stats: this.getDiskStats() };
    }

    return { ok: true, stats: this.getDiskStats() };
  }

  async ffprobeDurationSec(filePath) {
    const ff = this.getFfmpeg();
    if (!ff.ok || !fs.existsSync(filePath)) return null;
    try {
      const { stdout } = await execFileAsync(
        ff.ffprobePath,
        [
          "-v",
          "error",
          "-select_streams",
          "v:0",
          "-show_entries",
          "stream=codec_name:format=duration",
          "-of",
          "json",
          filePath,
        ],
        { timeout: 6000, windowsHide: true },
      );
      const parsed = JSON.parse(stdout || "{}");
      if (!parsed.streams || parsed.streams.length === 0) return null;
      const dur = Number(parsed?.format?.duration);
      return Number.isFinite(dur) && dur > 0 ? Number(dur.toFixed(2)) : null;
    } catch {
      return null;
    }
  }

  async recoverLeftoverChunks() {
    const root = this.getBufferRoot();
    const recDir = path.join(root, "recording");
    if (!fs.existsSync(recDir)) return 0;

    const files = fs
      .readdirSync(recDir)
      .filter((f) => /\.(mp4|mkv|webm)$/i.test(f));
    let recovered = 0;

    for (const fileName of files) {
      const src = path.join(recDir, fileName);
      const dur = await this.ffprobeDurationSec(src);
      if (!dur || dur <= 0) continue;

      const meta = this.parseMetaFromFilename(fileName);
      await this.finalizeChunk(fileName, {
        gameName: meta.gameName,
        gameId: "",
        sessionId: "recovered",
        startedAt: new Date().toISOString(),
        encoderUsed: this.probeResult?.encoder || "unknown",
        fps: this.settings.fps,
        resolution: this.settings.resolution,
        bitrateKbps: getBitrateKbps(this.settings.resolution, this.settings.fps),
        avgCpuPct: 0,
        recovered: true,
        preProbedDuration: dur,
      });
      recovered += 1;
    }

    return recovered;
  }

  parseMetaFromFilename(fileName) {
    const parts = fileName.replace(/\.(mp4|mkv|webm)$/i, "").split("_");
    if (parts.length >= 2 && /^\d{4}-\d{2}-\d{2}$/.test(parts[0])) {
      return { gameName: parts[1].replace(/-/g, " ") };
    }
    return { gameName: "Recorded Game" };
  }

  async finalizeChunk(fileName, sessionMeta) {
    const root = this.getBufferRoot();
    const src = path.join(root, "recording", fileName);
    const dst = path.join(root, "pending_upload", fileName);
    if (!fs.existsSync(src)) return;

    const durationSec =
      sessionMeta.preProbedDuration ?? (await this.ffprobeDurationSec(src));
    if (!durationSec || durationSec <= 0) {
      return;
    }

    // Move closed chunk into pending_upload/ BEFORE writing JSON (uploader only takes clips with JSON)
    fs.renameSync(src, dst);

    const hash = sha256File(dst);
    const avgCpuPct =
      typeof sessionMeta.avgCpuPct === "number"
        ? sessionMeta.avgCpuPct
        : this.computeAvgCpuPct();

    const jsonPath = dst.replace(/\.(mp4|mkv|webm)$/i, ".json");
    const sidecar = {
      gameName: sessionMeta.gameName,
      gameId: sessionMeta.gameId || "",
      sessionId: sessionMeta.sessionId,
      startedAt: sessionMeta.startedAt,
      durationSec,
      encoderUsed: sessionMeta.encoderUsed,
      fps: sessionMeta.fps,
      resolution: sessionMeta.resolution,
      bitrateKbps: sessionMeta.bitrateKbps,
      avgCpuPct,
      sha256: hash,
      ...(sessionMeta.recovered ? { recovered: true } : {}),
    };

    fs.writeFileSync(jsonPath, JSON.stringify(sidecar, null, 2), "utf8");
    this.logger?.success("RECORDER", `Chunk saved: ${fileName}`, {
      gameName: sessionMeta.gameName,
      durationSec,
      encoderUsed: sessionMeta.encoderUsed,
      avgCpuPct,
    });
    this.emitStatus();
  }

  computeAvgCpuPct() {
    if (this.cpuSamples.length === 0) return 0;
    const sum = this.cpuSamples.reduce((a, b) => a + b, 0);
    return Number((sum / this.cpuSamples.length).toFixed(2));
  }

  startCpuSampler() {
    if (this.cpuTimer) return;
    this.lastSysCpu = this.snapshotSysCpu();
    this.cpuTimer = setInterval(() => {
      const nextSys = this.snapshotSysCpu();
      if (this.lastSysCpu && nextSys.total > this.lastSysCpu.total) {
        const totalDelta = nextSys.total - this.lastSysCpu.total;
        const idleDelta = nextSys.idle - this.lastSysCpu.idle;
        this.systemCpuPct = Number(
          Math.max(0, Math.min(100, ((totalDelta - idleDelta) / totalDelta) * 100)).toFixed(1),
        );
      }
      this.lastSysCpu = nextSys;

      if (this.proc && this.proc.pid) {
        const pid = this.proc.pid;
        const cores = Math.max(1, os.cpus().length);
        let pct = 0;
        if (win32ReadProcessCpuMs) {
          const totalMs = win32ReadProcessCpuMs(pid);
          const nowTs = Date.now();
          if (totalMs != null) {
            if (
              this.lastProcCpu &&
              this.lastProcCpu.pid === pid &&
              nowTs > this.lastProcCpu.ts
            ) {
              const deltaCpuMs = Math.max(0, totalMs - this.lastProcCpu.totalMs);
              const deltaWallMs = nowTs - this.lastProcCpu.ts;
              pct = (deltaCpuMs / (deltaWallMs * cores)) * 100;
            }
            this.lastProcCpu = { pid, totalMs, ts: nowTs };
          }
          this.recorderCpuPct = Number(Math.max(0, Math.min(100, pct)).toFixed(2));
          this.cpuSamples.push(this.recorderCpuPct);
          if (this.cpuSamples.length > 300) this.cpuSamples.shift();
        } else if (process.platform === "darwin") {
          readMacProcessCpuPct(pid, cores).then((macPct) => {
            if (!this.proc || this.proc.pid !== pid) return;
            this.recorderCpuPct = Number(macPct.toFixed(2));
            this.cpuSamples.push(this.recorderCpuPct);
            if (this.cpuSamples.length > 300) this.cpuSamples.shift();
          });
        }
      } else {
        this.lastProcCpu = null;
        this.recorderCpuPct = 0;
      }
    }, 2000);
  }

  snapshotSysCpu() {
    const cpus = os.cpus();
    let idle = 0;
    let total = 0;
    for (const c of cpus) {
      for (const t of Object.values(c.times)) total += t;
      idle += c.times.idle;
    }
    return { idle, total };
  }

  async startRecording({
    app,
    hwnd = null,
    monitorIdx = 0,
    isManualTest = false,
    captureMode = "gfxcapture",
    allowDisplayBorder = null,
    fallbackAttempt = 0,
  }) {
    if (this.proc || this.isStarting) {
      return { ok: false, error: "Recording is already running." };
    }

    this.isStarting = true;
    this.abortStartRequested = false;

    try {
      const capCheck = this.enforceBufferCap();
      if (!capCheck.ok) {
        this.emitStatus();
        return { ok: false, error: capCheck.reason };
      }

      const ff = this.getFfmpeg();
      if (!ff.ok) {
        this.lastError = ff.error;
        this.state = "error";
        this.emitStatus();
        return { ok: false, error: ff.error };
      }

      const probe = await this.probeEncoders();
      if (this.abortStartRequested) {
        this.state = "idle";
        this.emitStatus();
        return { ok: false, error: "Recording aborted before start." };
      }
      if (!probe.ok || !probe.encoder) {
        this.lastError = probe.error || "No encoder available.";
        this.state = "error";
        this.emitStatus();
        return { ok: false, error: this.lastError };
      }

      const now = new Date();
      const gameName = app?.name || "Desktop Test";
      const gameId = app?.id || "manual:test";
      const slug = slugifyGameName(gameName);
      const dateStamp = getDateStamp(now);
      const timeStamp = getTimeStamp(now);
      const sessionId = crypto.randomUUID();
      const resolution = this.settings.resolution;
      const fps = this.settings.fps;
      const { width, height } = RESOLUTION_MAP[resolution] || RESOLUTION_MAP["1080p"];
      const bitrateKbps = getBitrateKbps(resolution, fps);
      const segmentSec = this.settings.chunkMinutes * 60;

      const isMac = process.platform === "darwin";
      const resolvedCaptureMode = isMac
        ? "avfoundation"
        : captureMode === "gfxcapture" && probe.captureMode === "ddagrab"
          ? "ddagrab"
          : captureMode;

      const root = this.getBufferRoot();
      const recDir = path.join(root, "recording");
      const outputPattern = path.join(
        recDir,
        `${dateStamp}_${slug}_${timeStamp}_chunk_%03d.mp4`,
      );

      let captureSetupArgs;
      if (isMac) {
        const screenIdx =
          typeof probe.macScreenIdx === "number"
            ? probe.macScreenIdx
            : await detectMacScreenDeviceIndex(ff.ffmpegPath, monitorIdx);
        if (this.abortStartRequested) {
          this.state = "idle";
          this.emitStatus();
          return { ok: false, error: "Recording aborted before start." };
        }
        const { inputArgs, vfArgs, encoderArgs } = buildMacCaptureArgs({
          encoder: probe.encoder,
          screenIdx,
          width,
          height,
          fps,
          bitrateKbps,
        });
        captureSetupArgs = [...inputArgs, ...vfArgs, ...encoderArgs];
      } else {
        const resolvedBorder =
          typeof allowDisplayBorder === "boolean"
            ? allowDisplayBorder
            : probe.allowDisplayBorder !== false;
        const { filterChain, encoderArgs } = buildFilterAndEncoderArgs({
          encoder: probe.encoder,
          captureMode: resolvedCaptureMode,
          hwnd,
          monitorIdx,
          width,
          height,
          fps,
          bitrateKbps,
          allowDisplayBorder: resolvedBorder,
        });
        captureSetupArgs = [
          "-filter_complex",
          filterChain,
          "-map",
          "[v]",
          ...encoderArgs,
        ];
      }

      const args = [
        "-hide_banner",
        "-loglevel",
        "warning",
        "-progress",
        "pipe:2",
        ...captureSetupArgs,
        "-f",
        "segment",
        "-segment_time",
        String(segmentSec),
        "-reset_timestamps",
        "1",
        "-segment_start_number",
        "1",
        "-segment_format_options",
        "movflags=+frag_keyframe+empty_moov+default_base_moof",
        "-segment_list",
        "pipe:1",
        "-segment_list_type",
        "flat",
        outputPattern,
      ];

      this.stoppingManual = false;
      this.lastError = null;
      this.alert = null;
      this.segmentBuffer = "";
      this.stderrBuffer = "";
      this.stderrRecentLines = [];
      this.slowSpeedSince = null;
      this.currentSpeed = null;
      this.liveFps = 0;
      this.elapsedSec = 0;
      this.cpuSamples = [];
      this.activeFilePath = path.join(
        recDir,
        `${dateStamp}_${slug}_${timeStamp}_chunk_001.mp4`,
      );
      this.activeFileSize = 0;
      this.lastGrowthAt = Date.now();

      const session = {
        sessionId,
        gameName,
        gameId,
        app,
        hwnd,
        monitorIdx,
        captureMode: resolvedCaptureMode,
        allowDisplayBorder:
          typeof allowDisplayBorder === "boolean"
            ? allowDisplayBorder
            : probe.allowDisplayBorder !== false,
        fallbackAttempt,
        isManualTest,
        startedAt: now.toISOString(),
        encoderUsed: probe.encoder,
        fps,
        resolution,
        bitrateKbps,
        dateStamp,
        slug,
        timeStamp,
        closedFiles: new Set(),
        finalizePromises: [],
      };

      const child = spawn(ff.ffmpegPath, args, {
        windowsHide: true,
        stdio: ["pipe", "pipe", "pipe"],
      });

      this.proc = child;
      this.activeSession = session;
      this.state = "recording";

      // Set FFmpeg to below-normal priority
      try {
        os.setPriority(child.pid, os.constants.priority.PRIORITY_BELOW_NORMAL);
      } catch {
        // ignore if OS restricts priority adjustment
      }

      child.stdout.on("data", (chunk) => {
        this.segmentBuffer += chunk.toString("utf8");
        const lines = this.segmentBuffer.split(/\r?\n/);
        this.segmentBuffer = lines.pop() || "";
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed) continue;
          const fileName = path.basename(trimmed);
          if (session.closedFiles.has(fileName)) continue;
          session.closedFiles.add(fileName);
          const p = this.finalizeChunk(fileName, session).catch((err) => {
            this.lastError = `Finalize failed: ${err.message}`;
            this.emitStatus();
          });
          session.finalizePromises.push(p);
        }
      });

      child.stderr.on("data", (chunk) => {
        this.stderrBuffer += chunk.toString("utf8");
        const lines = this.stderrBuffer.split(/\r?\n/);
        this.stderrBuffer = lines.pop() || "";
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed) continue;
          if (trimmed.startsWith("fps=")) {
            const fpsVal = parseFloat(trimmed.replace("fps=", ""));
            if (Number.isFinite(fpsVal) && fpsVal >= 0) {
              this.liveFps = Number(fpsVal.toFixed(1));
            }
          } else if (trimmed.startsWith("out_time_us=")) {
            const usVal = parseInt(trimmed.replace("out_time_us=", ""), 10);
            if (Number.isFinite(usVal) && usVal >= 0) {
              this.elapsedSec = Math.floor(usVal / 1_000_000);
            }
          } else if (trimmed.startsWith("speed=")) {
            const val = parseFloat(trimmed.replace("speed=", "").replace("x", ""));
            if (Number.isFinite(val)) {
              this.currentSpeed = val;
              if (val < 0.9) {
                if (!this.slowSpeedSince) this.slowSpeedSince = Date.now();
                else if (Date.now() - this.slowSpeedSince >= SLOW_SPEED_TIMEOUT_MS) {
                  this.lowerProfileHint = true;
                  this.alert = `Encoding speed dropped below 0.90x (${val.toFixed(2)}x). Consider lowering resolution/FPS next session.`;
                  this.emitStatus();
                }
              } else {
                this.slowSpeedSince = null;
              }
            }
          } else if (!trimmed.includes("=")) {
            this.stderrRecentLines.push(trimmed.slice(0, 260));
            if (this.stderrRecentLines.length > 12) {
              this.stderrRecentLines.shift();
            }
            const lower = trimmed.toLowerCase();
            const isBenignFallback =
              lower.includes("falling back to default") ||
              lower.includes("color range not set") ||
              lower.includes("not enough frames to estimate rate");
            if (
              !isBenignFallback &&
              (lower.includes("error") ||
                lower.includes("failed") ||
                lower.includes("cannot") ||
                lower.includes("unable") ||
                lower.includes("denied") ||
                lower.includes("invalid"))
            ) {
              this.lastError = trimmed.slice(0, 220);
            }
          }
        }
      });

      this.startHealthCheck(session);
      this.logger?.info(
        "RECORDER",
        `Recording started: ${gameName} (${resolution} @ ${fps}fps, ${probe.encoder})`,
        {
          gameName,
          gameId,
          sessionId,
          encoder: probe.encoder,
          captureMode: resolvedCaptureMode,
          isManualTest,
        },
      );

      child.on("error", (err) => {
        this.lastError = `FFmpeg spawn error: ${err.message}`;
        this.logger?.error("FFMPEG", this.lastError, {
          critical: true,
          code: "FFMPEG_SPAWN_ERROR",
          gameName,
          stack: err.stack || null,
        });
        this.exitPromise = this.handleProcessExit(session, -1);
      });

      child.on("exit", (code) => {
        this.exitPromise = this.handleProcessExit(session, code);
      });

      this.emitStatus();
      return { ok: true, session };
    } catch (err) {
      this.proc = null;
      this.activeSession = null;
      this.state = "error";
      this.lastError = err.message;
      this.emitStatus();
      return { ok: false, error: err.message };
    } finally {
      this.isStarting = false;
    }
  }

  startHealthCheck(session) {
    this.stopHealthCheck();
    this.healthTimer = setInterval(() => {
      if (!this.proc || !this.activeSession) return;
      const root = this.getBufferRoot();
      const recDir = path.join(root, "recording");

      // Find newest chunk for this session
      try {
        const prefix = `${session.dateStamp}_${session.slug}_${session.timeStamp}_chunk_`;
        const files = fs
          .readdirSync(recDir)
          .filter((f) => f.startsWith(prefix) && f.endsWith(".mp4"))
          .sort();
        const newest = files[files.length - 1];
        if (newest) {
          const full = path.join(recDir, newest);
          const sz = fs.statSync(full).size;
          if (full !== this.activeFilePath || sz > this.activeFileSize) {
            this.activeFilePath = full;
            this.activeFileSize = sz;
            this.lastGrowthAt = Date.now();
          }
        }
      } catch {
        // ignore
      }

      if (Date.now() - this.lastGrowthAt >= STALL_TIMEOUT_MS) {
        this.lastError = "Recording stalled (no file growth for 10s). Restarting...";
        this.emitStatus();
        this.forceRestartCurrentSession();
      }
    }, 2000);
  }

  stopHealthCheck() {
    if (this.healthTimer) {
      clearInterval(this.healthTimer);
      this.healthTimer = null;
    }
  }

  async forceRestartCurrentSession() {
    const session = this.activeSession;
    if (!session) return;
    await this.stopRecording({ isInternalRestart: true });
    this.scheduleRestartIfAllowed(session);
  }

  async handleProcessExit(session, code) {
    this.stopHealthCheck();
    const wasManual = this.stoppingManual;
    this.proc = null;

    // Finalize any remaining buffered segment_list entry + leftover chunk files
    try {
      const trailing = (this.segmentBuffer || "").trim();
      this.segmentBuffer = "";
      if (trailing) {
        const trailingName = path.basename(trailing);
        if (!session.closedFiles.has(trailingName)) {
          session.closedFiles.add(trailingName);
          session.finalizePromises.push(
            this.finalizeChunk(trailingName, session).catch((err) => {
              this.lastError = `Finalize failed: ${err.message}`;
            }),
          );
        }
      }

      const root = this.getBufferRoot();
      const recDir = path.join(root, "recording");
      const prefix = `${session.dateStamp}_${session.slug}_${session.timeStamp}_chunk_`;
      if (fs.existsSync(recDir)) {
        const leftovers = fs
          .readdirSync(recDir)
          .filter((f) => f.startsWith(prefix) && f.endsWith(".mp4"))
          .sort();
        for (const fileName of leftovers) {
          if (session.closedFiles.has(fileName)) continue;
          session.closedFiles.add(fileName);
          session.finalizePromises.push(
            this.finalizeChunk(fileName, session).catch((err) => {
              this.lastError = `Finalize failed: ${err.message}`;
            }),
          );
        }
      }

      if (session.finalizePromises?.length) {
        await Promise.allSettled(session.finalizePromises);
      }
    } catch (err) {
      this.lastError = `Chunk finalization error: ${err.message}`;
    }

    if (wasManual) {
      this.activeSession = null;
      this.state = "idle";
      this.lastError = null;
      this.currentSpeed = null;
      this.liveFps = 0;
      this.elapsedSec = 0;
      this.emitStatus();
      return;
    }

    if (code !== 0) {
      const stderrTail = [...this.stderrRecentLines];
      this.lastError =
        this.lastError || `FFmpeg exited unexpectedly (code ${code}).`;
      this.logger?.error("FFMPEG", this.lastError, {
        code: "FFMPEG_EXIT_NONZERO",
        exitCode: code,
        gameName: session.gameName,
        captureMode: session.captureMode,
        hwnd: session.hwnd,
        stderrTail,
      });
      this.scheduleRestartIfAllowed(session);
    } else {
      this.activeSession = null;
      this.state = "idle";
      this.lastError = null;
      this.currentSpeed = null;
      this.liveFps = 0;
      this.elapsedSec = 0;
      this.logger?.info("RECORDER", `Recording finished cleanly: ${session.gameName}`);
      this.emitStatus();
    }
  }

  scheduleRestartIfAllowed(session) {
    if (this.stoppingManual || session.isManualTest) {
      this.activeSession = null;
      this.state = "error";
      this.emitStatus();
      return;
    }

    const now = Date.now();
    this.restartTimestamps = this.restartTimestamps.filter(
      (t) => now - t < RESTART_WINDOW_MS,
    );
    this.restartTimestamps.push(now);

    if (this.restartTimestamps.length > MAX_RESTARTS_IN_WINDOW) {
      this.activeSession = null;
      this.state = "error";
      this.alert =
        "Recording stopped after 3 unexpected failures in 5 minutes.";
      this.logger?.error("RECORDER", this.alert, {
        critical: true,
        code: "MAX_RESTARTS_EXCEEDED",
        gameName: session.gameName,
      });
      this.emitStatus();
      return;
    }

    // Re-probe on next start after failure; on Windows fallback cleanly if window/HWND capture failed
    const nextAttempt = (session.fallbackAttempt || 0) + 1;
    let nextHwnd = session.hwnd;
    let nextCaptureMode = session.captureMode;
    let nextBorder = session.allowDisplayBorder !== false;

    if (process.platform === "win32") {
      const freshHwnd = this.getFreshHwnd ? this.getFreshHwnd() : null;
      if (nextAttempt === 1 && freshHwnd && freshHwnd !== session.hwnd) {
        nextHwnd = freshHwnd;
      } else if (session.captureMode === "gfxcapture" && session.hwnd) {
        // Emulator/elevated/OpenGL child window blocked gfxcapture=hwnd -> switch to monitor capture
        nextHwnd = null;
        nextBorder = false;
      } else if (session.captureMode === "gfxcapture" && !session.hwnd) {
        // Final Windows capture fallback -> ddagrab desktop duplication
        nextCaptureMode = "ddagrab";
      }
      this.logger?.warn(
        "RECORDER",
        `Retrying Windows capture (${nextCaptureMode}${nextHwnd ? ` hwnd=${nextHwnd}` : " monitor"}) for ${session.gameName}`,
        { attempt: nextAttempt, nextCaptureMode, nextHwnd },
      );
    }

    this.activeSession = null;
    this.state = "idle";
    this.emitStatus();
    setTimeout(() => {
      if (this.stoppingManual || this.proc) return;
      this.probeEncoders({ force: true }).then(() => {
        this.startRecording({
          app: session.app,
          hwnd: nextHwnd,
          monitorIdx: session.monitorIdx,
          captureMode: nextCaptureMode,
          allowDisplayBorder: nextBorder,
          fallbackAttempt: nextAttempt,
        });
      });
    }, 1500);
  }

  async stopRecording({ isInternalRestart = false } = {}) {
    if (this.isStarting && !this.proc) {
      this.abortStartRequested = true;
    }
    if (!this.proc) {
      this.state = "idle";
      this.activeSession = null;
      this.emitStatus();
      return { ok: true };
    }

    if (!isInternalRestart) {
      this.stoppingManual = true;
    }
    this.stopHealthCheck();
    this.state = "stopping";
    this.emitStatus();

    const child = this.proc;
    await new Promise((resolve) => {
      let resolved = false;
      const finish = () => {
        if (resolved) return;
        resolved = true;
        resolve();
      };

      child.once("exit", finish);

      try {
        if (child.stdin && !child.stdin.destroyed) {
          child.stdin.write("q\n");
          child.stdin.end();
        }
      } catch {
        // ignore
      }

      setTimeout(() => {
        if (!resolved) {
          try {
            child.kill("SIGKILL");
          } catch {
            // ignore
          }
          finish();
        }
      }, STOP_GRACE_MS);
    });

    // Wait for handleProcessExit() to finish moving chunks and writing JSON sidecars
    if (this.exitPromise) {
      await this.exitPromise;
      this.exitPromise = null;
    }

    return { ok: true };
  }

  getStatus() {
    const ff = this.getFfmpeg();
    const disk = this.getDiskStats();
    return {
      state: this.state,
      ffmpegOk: ff.ok,
      ffmpegVersion: ff.version,
      ffmpegError: ff.ok ? null : ff.error,
      encoder: this.probeResult?.encoder || null,
      captureMode:
        this.activeSession?.captureMode ||
        (process.platform === "darwin" ? "avfoundation" : "gfxcapture"),
      activeGame: this.activeSession
        ? {
            name: this.activeSession.gameName,
            id: this.activeSession.gameId,
            sessionId: this.activeSession.sessionId,
            startedAt: this.activeSession.startedAt,
            isManualTest: Boolean(this.activeSession.isManualTest),
          }
        : null,
      systemCpuPct: this.systemCpuPct,
      recorderCpuPct: this.recorderCpuPct,
      encodingSpeed: this.currentSpeed,
      liveFps: this.liveFps,
      elapsedSec: this.elapsedSec,
      lowerProfileHint: this.lowerProfileHint,
      pendingUploadBytes: disk.pendingUploadBytes,
      totalBufferBytes: disk.totalBufferBytes,
      freeDiskGb: disk.freeGb,
      settings: this.settings,
      lastError: this.lastError,
      alert: this.alert,
    };
  }

  emitStatus() {
    this.onStatusChange?.(this.getStatus());
  }

  destroy() {
    this.stopHealthCheck();
    if (this.cpuTimer) {
      clearInterval(this.cpuTimer);
      this.cpuTimer = null;
    }
  }
}

module.exports = {
  PlayTraceRecorder,
  DEFAULT_SETTINGS,
  MIN_FREE_DISK_GB,
};
