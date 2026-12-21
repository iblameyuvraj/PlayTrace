const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const { app } = require("electron");

let cachedInfo = null;

function getFfmpegDir() {
  if (app && app.isPackaged) {
    return path.join(process.resourcesPath, "ffmpeg");
  }
  return path.join(__dirname, "..", "resources", "ffmpeg");
}

function sha256File(filePath) {
  const hash = crypto.createHash("sha256");
  const fd = fs.openSync(filePath, "r");
  try {
    const buf = Buffer.allocUnsafe(1024 * 1024);
    let bytesRead = 0;
    while ((bytesRead = fs.readSync(fd, buf, 0, buf.length, null)) > 0) {
      hash.update(bytesRead === buf.length ? buf : buf.subarray(0, bytesRead));
    }
  } finally {
    fs.closeSync(fd);
  }
  return hash.digest("hex");
}

/**
 * Resolve ONLY the pinned bundled FFmpeg/FFprobe binaries.
 * Never falls back to PATH (per RECORDING_PLAN.md security & version policy).
 */
function resolveBundledFfmpeg() {
  if (cachedInfo && cachedInfo.ok) return cachedInfo;

  const dir = getFfmpegDir();
  const exeSuffix = process.platform === "win32" ? ".exe" : "";
  const ffmpegPath = path.join(dir, `ffmpeg${exeSuffix}`);
  const ffprobePath = path.join(dir, `ffprobe${exeSuffix}`);
  const manifestPath = path.join(dir, "manifest.json");

  if (!fs.existsSync(ffmpegPath) || !fs.existsSync(ffprobePath)) {
    return {
      ok: false,
      error: `Pinned FFmpeg 8.1+ binary missing in ${dir}. Do not rely on PATH.`,
      dir,
      ffmpegPath,
      ffprobePath,
      version: null,
      ffmpegSha256: null,
    };
  }

  let version = "unknown";
  let expectedFfmpegHash = null;
  let expectedFfprobeHash = null;

  if (fs.existsSync(manifestPath)) {
    try {
      const manifestRaw = fs
        .readFileSync(manifestPath, "utf8")
        .replace(/^\uFEFF/, "");
      const manifest = JSON.parse(manifestRaw);
      if (manifest.version) version = String(manifest.version);
      if (manifest.ffmpegSha256) {
        expectedFfmpegHash = String(manifest.ffmpegSha256).toLowerCase();
      }
      if (manifest.ffprobeSha256) {
        expectedFfprobeHash = String(manifest.ffprobeSha256).toLowerCase();
      }
    } catch {
      return {
        ok: false,
        error: `Failed to parse FFmpeg manifest at ${manifestPath}.`,
        dir,
        ffmpegPath,
        ffprobePath,
        version: null,
        ffmpegSha256: null,
      };
    }
  }

  const ffmpegSha256 = sha256File(ffmpegPath);
  const ffprobeSha256 = sha256File(ffprobePath);

  if (expectedFfmpegHash && ffmpegSha256 !== expectedFfmpegHash) {
    return {
      ok: false,
      error: "Pinned ffmpeg.exe SHA-256 verification failed.",
      dir,
      ffmpegPath,
      ffprobePath,
      version,
      ffmpegSha256,
    };
  }

  if (expectedFfprobeHash && ffprobeSha256 !== expectedFfprobeHash) {
    return {
      ok: false,
      error: "Pinned ffprobe.exe SHA-256 verification failed.",
      dir,
      ffmpegPath,
      ffprobePath,
      version,
      ffmpegSha256,
    };
  }

  cachedInfo = {
    ok: true,
    dir,
    ffmpegPath,
    ffprobePath,
    version,
    ffmpegSha256,
    ffprobeSha256,
    error: null,
  };
  return cachedInfo;
}

module.exports = {
  getFfmpegDir,
  resolveBundledFfmpeg,
  sha256File,
};
