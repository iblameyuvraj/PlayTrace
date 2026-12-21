const fs = require("fs");
const path = require("path");

/**
 * Resumable upload coordinator.
 * - Strictly 1 clip at a time
 * - Pauses while a whitelisted game is focused (when pauseUploadsWhileGaming is true)
 * - Only queues clips that have a matching `.json` sidecar
 * - Contains ZERO storage keys (awaits server-issued short-lived upload URLs)
 */
class UploadCoordinator {
  constructor({ getBufferRoot, shouldPause }) {
    this.getBufferRoot = getBufferRoot;
    this.shouldPause = shouldPause;
    this.status = "idle"; // idle | paused_gaming | awaiting_endpoint
  }

  listReadyClips() {
    const root = this.getBufferRoot();
    const dir = path.join(root, "pending_upload");
    if (!fs.existsSync(dir)) return [];
    const items = [];
    for (const name of fs.readdirSync(dir)) {
      if (!/\.(mp4|mkv|webm)$/i.test(name)) continue;
      const videoPath = path.join(dir, name);
      const jsonPath = videoPath.replace(/\.(mp4|mkv|webm)$/i, ".json");
      // Uploader ONLY takes clips that have a finalized JSON sidecar
      if (!fs.existsSync(jsonPath)) continue;
      try {
        const stat = fs.statSync(videoPath);
        const meta = JSON.parse(fs.readFileSync(jsonPath, "utf8"));
        items.push({
          fileName: name,
          videoPath,
          jsonPath,
          sizeBytes: stat.size,
          meta,
        });
      } catch {
        // skip unreadable clip
      }
    }
    return items;
  }

  getSummary() {
    const ready = this.listReadyClips();
    const paused = Boolean(this.shouldPause?.());
    this.status =
      ready.length === 0
        ? "idle"
        : paused
          ? "paused_gaming"
          : "awaiting_endpoint";
    return {
      status: this.status,
      readyCount: ready.length,
      readyBytes: ready.reduce((acc, item) => acc + item.sizeBytes, 0),
    };
  }
}

module.exports = {
  UploadCoordinator,
};
