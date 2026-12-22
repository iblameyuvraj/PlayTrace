const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const MAX_MEMORY_LOGS = 500;
const MAX_LOG_FILE_BYTES = 5 * 1024 * 1024; // 5 MB rotation threshold

const TAG_COLOR_MAP = {
  RECORDER: "#FF6A00",
  WATCHER: "#38BDF8",
  FFMPEG: "#A855F7",
  DISK: "#F59E0B",
  NETWORK: "#06B6D4",
  PIN: "#EC4899",
  AUTH: "#6366F1",
  SYSTEM: "#10B981",
  OVERLAY: "#8B5CF6",
  UPLOAD: "#22C55E",
  ERROR: "#EF4444",
};

const ANSI_RESET = "\x1b[0m";
const ANSI_TAG_COLORS = {
  RECORDER: "\x1b[38;5;208m",
  WATCHER: "\x1b[36m",
  FFMPEG: "\x1b[35m",
  DISK: "\x1b[33m",
  NETWORK: "\x1b[96m",
  PIN: "\x1b[95m",
  AUTH: "\x1b[94m",
  SYSTEM: "\x1b[32m",
  OVERLAY: "\x1b[34m",
  UPLOAD: "\x1b[92m",
  ERROR: "\x1b[31m",
};

const VALID_LEVELS = new Set(["info", "warn", "error", "success", "debug"]);

function resolveTagColor(tag, level) {
  if (level === "error") return TAG_COLOR_MAP.ERROR;
  const upper = String(tag || "SYSTEM").toUpperCase();
  return TAG_COLOR_MAP[upper] || "#9CA3AF";
}

function resolvePriority(level, meta = {}) {
  if (level === "error") {
    return meta?.critical ? 3 : 2;
  }
  if (level === "warn") return 1;
  return 0;
}

class PlayTraceLogger {
  constructor({ userDataDir, onEntry } = {}) {
    this.logsDir = path.join(userDataDir, "logs");
    this.logFilePath = path.join(this.logsDir, "playtrace.jsonl");
    this.onEntry = onEntry;
    this.entries = [];

    fs.mkdirSync(this.logsDir, { recursive: true });
    this.loadExistingEntries();
  }

  loadExistingEntries() {
    try {
      if (!fs.existsSync(this.logFilePath)) return;
      const raw = fs.readFileSync(this.logFilePath, "utf8");
      const lines = raw.split(/\r?\n/).filter(Boolean);
      const tail = lines.slice(-MAX_MEMORY_LOGS);
      const parsed = [];
      for (const line of tail) {
        try {
          parsed.push(JSON.parse(line));
        } catch {
          // ignore malformed line
        }
      }
      this.entries = parsed;
    } catch {
      this.entries = [];
    }
  }

  rotateIfOversized() {
    try {
      if (!fs.existsSync(this.logFilePath)) return;
      const st = fs.statSync(this.logFilePath);
      if (st.size < MAX_LOG_FILE_BYTES) return;
      const backup = path.join(this.logsDir, "playtrace.prev.jsonl");
      if (fs.existsSync(backup)) fs.unlinkSync(backup);
      fs.renameSync(this.logFilePath, backup);
    } catch {
      // ignore rotation errors
    }
  }

  log({ level = "info", tag = "SYSTEM", message = "", meta = {} }) {
    const cleanLevel = VALID_LEVELS.has(level) ? level : "info";
    const cleanTag = String(tag || "SYSTEM").toUpperCase();
    const cleanMsg = String(message || "").trim();
    if (!cleanMsg) return null;

    const now = new Date().toISOString();
    const tagColor = resolveTagColor(cleanTag, cleanLevel);
    const priority = resolvePriority(cleanLevel, meta);
    const cleanMeta =
      meta && typeof meta === "object" && !Array.isArray(meta) ? meta : {};

    // Error events populate the dedicated `error_logs` payload for priority sync
    const errorLogs =
      cleanLevel === "error"
        ? {
            severity: priority >= 3 ? "critical" : "high",
            tag: cleanTag,
            message: cleanMsg,
            code: cleanMeta.code || null,
            stack: cleanMeta.stack || null,
            context: cleanMeta,
            captured_at: now,
          }
        : null;

    const entry = {
      id: crypto.randomUUID(),
      level: cleanLevel,
      tag: cleanTag,
      tagColor,
      message: cleanMsg,
      meta: cleanMeta,
      error_logs: errorLogs,
      priority,
      createdAt: now,
    };

    this.entries.push(entry);
    if (this.entries.length > MAX_MEMORY_LOGS) {
      this.entries.shift();
    }

    this.rotateIfOversized();
    try {
      fs.appendFileSync(this.logFilePath, `${JSON.stringify(entry)}\n`, "utf8");
    } catch {
      // ignore write failure
    }

    // Colored terminal output for dev console
    const ansiColor =
      cleanLevel === "error"
        ? ANSI_TAG_COLORS.ERROR
        : ANSI_TAG_COLORS[cleanTag] || "\x1b[37m";
    const prefix = `${ansiColor}[${cleanTag}]${ANSI_RESET}`;
    if (cleanLevel === "error") {
      console.error(`${prefix} ${cleanMsg}`);
    } else if (cleanLevel === "warn") {
      console.warn(`${prefix} ${cleanMsg}`);
    } else {
      console.log(`${prefix} ${cleanMsg}`);
    }

    this.onEntry?.(entry);
    return entry;
  }

  info(tag, message, meta) {
    return this.log({ level: "info", tag, message, meta });
  }

  success(tag, message, meta) {
    return this.log({ level: "success", tag, message, meta });
  }

  warn(tag, message, meta) {
    return this.log({ level: "warn", tag, message, meta });
  }

  error(tag, message, meta) {
    return this.log({ level: "error", tag, message, meta });
  }

  debug(tag, message, meta) {
    return this.log({ level: "debug", tag, message, meta });
  }

  list({ limit = 300, level = null, tag = null } = {}) {
    let items = this.entries;
    if (level) {
      items = items.filter((e) => e.level === level);
    }
    if (tag) {
      const upper = String(tag).toUpperCase();
      items = items.filter((e) => e.tag === upper);
    }
    const max = Math.max(1, Math.min(MAX_MEMORY_LOGS, Number(limit) || 300));
    return items.slice(-max).reverse();
  }

  clear() {
    this.entries = [];
    try {
      if (fs.existsSync(this.logFilePath)) {
        fs.writeFileSync(this.logFilePath, "", "utf8");
      }
      const backup = path.join(this.logsDir, "playtrace.prev.jsonl");
      if (fs.existsSync(backup)) {
        fs.unlinkSync(backup);
      }
    } catch {
      // ignore clear failure
    }
    return { ok: true };
  }

  getLogFilePath() {
    return this.logFilePath;
  }
}

module.exports = {
  PlayTraceLogger,
  TAG_COLOR_MAP,
};
