const { execFileSync } = require("child_process");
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

function readBinaryVersion(ffmpegPath) {
  try {
    const out = execFileSync(ffmpegPath, ["-version"], {
      encoding: "utf8",
      timeout: 2500,
    });
    const m = out.match(/ffmpeg version\s+([^\s]+)/i);
    return m ? m[1] : "unknown";
  } catch {
    return "unknown";
  }
}

/**
 * Resolve FFmpeg & FFprobe binaries:
 * - Windows: strictly pinned bundled binaries + SHA-256 verification (never PATH).
 * - macOS: bundled mac binaries if present, otherwise standard Homebrew/system paths.
 */
function resolveBundledFfmpeg() {
  if (cachedInfo && cachedInfo.ok) return cachedInfo;

  if (process.platform === "darwin") {
    const resDir = getFfmpegDir();
    const candidates = [
      {
        dir: path.join(resDir, "mac"),
        ffmpeg: path.join(resDir, "mac", "ffmpeg"),
        ffprobe: path.join(resDir, "mac", "ffprobe"),
      },
      {
        dir: resDir,
        ffmpeg: path.join(resDir, "ffmpeg"),
        ffprobe: path.join(resDir, "ffprobe"),
      },
      {
        dir: "/opt/homebrew/bin",
        ffmpeg: "/opt/homebrew/bin/ffmpeg",
        ffprobe: "/opt/homebrew/bin/ffprobe",
      },
      {
        dir: "/usr/local/bin",
        ffmpeg: "/usr/local/bin/ffmpeg",
        ffprobe: "/usr/local/bin/ffprobe",
      },
    ];

    for (const c of candidates) {
      if (fs.existsSync(c.ffmpeg) && fs.existsSync(c.ffprobe)) {
        const version = readBinaryVersion(c.ffmpeg);
        cachedInfo = {
          ok: true,
          dir: c.dir,
          ffmpegPath: c.ffmpeg,
          ffprobePath: c.ffprobe,
          version,
          ffmpegSha256: sha256File(c.ffmpeg),
          ffprobeSha256: sha256File(c.ffprobe),
          error: null,
        };
        return cachedInfo;
      }
    }

    return {
      ok: false,
      error:
        "FFmpeg not found on macOS. Install via `brew install ffmpeg` or bundle under resources/ffmpeg/mac/.",
      dir: resDir,
      ffmpegPath: "/opt/homebrew/bin/ffmpeg",
      ffprobePath: "/opt/homebrew/bin/ffprobe",
      version: null,
      ffmpegSha256: null,
    };
  }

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
