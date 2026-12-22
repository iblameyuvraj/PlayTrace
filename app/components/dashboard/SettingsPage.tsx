import { useEffect, useState } from "react";
import { Check, SlidersHorizontal } from "lucide-react";
import type { CaptureSettings } from "@/vite-env";

interface SettingsPageProps {
  onManageGames: () => void;
}

const STORAGE_KEY = "playtrace_capture_settings";

const DEFAULT_SETTINGS: CaptureSettings = {
  resolution: "1080p",
  fps: 60,
  chunkMinutes: 5,
  maxBufferGb: 30,
  pauseUploadsWhileGaming: true,
  allowSoftwareFallback: false,
};

function loadSettings(): CaptureSettings {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      return {
        resolution: parsed.resolution === "720p" ? "720p" : "1080p",
        fps: Number(parsed.fps) === 30 ? 30 : 60,
        chunkMinutes: Number(parsed.chunkMinutes) === 10 ? 10 : 5,
        maxBufferGb: Math.max(10, Math.min(200, Number(parsed.maxBufferGb) || 30)),
        pauseUploadsWhileGaming:
          typeof parsed.pauseUploadsWhileGaming === "boolean"
            ? parsed.pauseUploadsWhileGaming
            : typeof parsed.throttleWhileGaming === "boolean"
              ? parsed.throttleWhileGaming
              : true,
        allowSoftwareFallback: Boolean(parsed.allowSoftwareFallback),
      };
    }
  } catch {
    // ignore
  }
  return { ...DEFAULT_SETTINGS };
}

export function SettingsPage({ onManageGames }: SettingsPageProps) {
  const [settings, setSettings] = useState<CaptureSettings>(loadSettings);
  const [savedNotice, setSavedNotice] = useState(false);
  const [overlayEnabled, setOverlayEnabled] = useState(true);
  const [autoLaunch, setAutoLaunch] = useState(true);

  useEffect(() => {
    window.electronAPI?.updateSettings?.(settings).catch(() => {});
    window.electronAPI
      ?.getOverlayEnabled?.()
      .then((enabled) => setOverlayEnabled(Boolean(enabled)))
      .catch(() => {});
    window.electronAPI
      ?.getAutoLaunch?.()
      .then((res) => {
        if (res && typeof res.enabled === "boolean") {
          setAutoLaunch(res.enabled);
        }
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggleAutoLaunch = () => {
    const next = !autoLaunch;
    setAutoLaunch(next);
    window.electronAPI?.setAutoLaunch?.(next).catch(() => {});
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 1400);
  };

  const toggleOverlay = () => {
    const next = !overlayEnabled;
    setOverlayEnabled(next);
    window.electronAPI?.setOverlayEnabled?.(next).catch(() => {});
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 1400);
  };

  const update = (patch: Partial<CaptureSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      window.electronAPI?.updateSettings?.(next).catch(() => {});
      return next;
    });
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 1400);
  };

  const estBitrateMbps =
    settings.resolution === "720p"
      ? settings.fps === 30
        ? 3
        : 4
      : settings.fps === 30
        ? 5
        : 6;

  return (
    <div className="space-y-6">
      <div className="flex items-end justify-between border-b border-white/[0.08] pb-5">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-[#FF6A00]">
            Capture &amp; Buffer
          </p>
          <h1 className="mt-1.5 text-2xl font-semibold tracking-tight text-white">
            Settings
          </h1>
        </div>
        {savedNotice ? (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 font-mono text-[11px] text-emerald-300">
            <Check className="size-3" />
            Synced
          </span>
        ) : null}
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {/* Video Quality */}
        <div className="rounded-2xl border border-white/[0.08] bg-[#0d0d11] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-white">Video Encoding</h2>
            <span className="font-mono text-[10.5px] text-zinc-400">
              ~{estBitrateMbps} Mbps CBR • No audio
            </span>
          </div>

          <div>
            <p className="mb-2 text-xs text-zinc-400">Resolution</p>
            <div className="grid grid-cols-2 gap-2">
              {(["720p", "1080p"] as const).map((res) => (
                <button
                  key={res}
                  type="button"
                  onClick={() => update({ resolution: res })}
                  className={`rounded-xl border py-2 text-xs font-medium transition cursor-pointer ${
                    settings.resolution === res
                      ? "border-[#FF6A00] bg-[#FF6A00]/15 text-white"
                      : "border-white/10 bg-[#141419] text-zinc-400 hover:text-white"
                  }`}
                >
                  {res}
                </button>
              ))}
            </div>
          </div>

          <div>
            <p className="mb-2 text-xs text-zinc-400">Frame Rate</p>
            <div className="grid grid-cols-2 gap-2">
              {([30, 60] as const).map((fps) => (
                <button
                  key={fps}
                  type="button"
                  onClick={() => update({ fps })}
                  className={`rounded-xl border py-2 text-xs font-medium transition cursor-pointer ${
                    settings.fps === fps
                      ? "border-[#FF6A00] bg-[#FF6A00]/15 text-white"
                      : "border-white/10 bg-[#141419] text-zinc-400 hover:text-white"
                  }`}
                >
                  {fps} FPS
                </button>
              ))}
            </div>
          </div>

          <div>
            <p className="mb-2 text-xs text-zinc-400">Chunk Interval</p>
            <div className="grid grid-cols-2 gap-2">
              {([5, 10] as const).map((mins) => (
                <button
                  key={mins}
                  type="button"
                  onClick={() => update({ chunkMinutes: mins })}
                  className={`rounded-xl border py-2 text-xs font-medium transition cursor-pointer ${
                    settings.chunkMinutes === mins
                      ? "border-[#FF6A00] bg-[#FF6A00]/15 text-white"
                      : "border-white/10 bg-[#141419] text-zinc-400 hover:text-white"
                  }`}
                >
                  {mins} min
                </button>
              ))}
            </div>
          </div>

          <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-white/[0.08] bg-[#141419] p-3.5 select-none">
            <button
              type="button"
              role="checkbox"
              aria-checked={settings.allowSoftwareFallback}
              onClick={() =>
                update({
                  allowSoftwareFallback: !settings.allowSoftwareFallback,
                })
              }
              className={`mt-0.5 flex size-4 shrink-0 items-center justify-center rounded border transition cursor-pointer ${
                settings.allowSoftwareFallback
                  ? "border-[#FF6A00] bg-[#FF6A00] text-white"
                  : "border-white/25 bg-[#161619] text-transparent"
              }`}
            >
              <Check className="size-3" strokeWidth={3} />
            </button>
            <div className="text-xs leading-snug text-zinc-300">
              Allow software fallback (<code>libx264 -threads 2</code>). Off by
              default to prevent game FPS drops on weak CPUs.
            </div>
          </label>
        </div>

        {/* Buffer & Network */}
        <div className="rounded-2xl border border-white/[0.08] bg-[#0d0d11] p-5 space-y-5">
          <h2 className="text-sm font-semibold text-white">
            Local Storage &amp; Bandwidth
          </h2>

          <div>
            <div className="mb-2 flex items-center justify-between text-xs">
              <span className="text-zinc-400">Max Local Buffer Cap</span>
              <span className="font-mono font-semibold text-white">
                {settings.maxBufferGb} GB
              </span>
            </div>
            <input
              type="range"
              min={10}
              max={100}
              step={5}
              value={settings.maxBufferGb}
              onChange={(e) =>
                update({ maxBufferGb: Number(e.target.value) })
              }
              className="w-full accent-[#FF6A00] cursor-pointer"
            />
            <p className="mt-1.5 font-mono text-[10.5px] text-zinc-500">
              Never deletes pending uploads. Also pauses below 10 GB free disk.
            </p>
          </div>

          <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-white/[0.08] bg-[#141419] p-3.5 select-none">
            <button
              type="button"
              role="checkbox"
              aria-checked={settings.pauseUploadsWhileGaming}
              onClick={() =>
                update({
                  pauseUploadsWhileGaming: !settings.pauseUploadsWhileGaming,
                })
              }
              className={`mt-0.5 flex size-4 shrink-0 items-center justify-center rounded border transition cursor-pointer ${
                settings.pauseUploadsWhileGaming
                  ? "border-[#FF6A00] bg-[#FF6A00] text-white"
                  : "border-white/25 bg-[#161619] text-transparent"
              }`}
            >
              <Check className="size-3" strokeWidth={3} />
            </button>
            <div className="text-xs leading-snug text-zinc-300">
              <span className="font-medium text-white">
                Pause uploads while gaming
              </span>{" "}
              (recommended, prevents ping spikes while a whitelisted game is
              focused).
            </div>
          </label>

          <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-white/[0.08] bg-[#141419] p-3.5 select-none">
            <button
              type="button"
              role="checkbox"
              aria-checked={overlayEnabled}
              onClick={toggleOverlay}
              className={`mt-0.5 flex size-4 shrink-0 items-center justify-center rounded border transition cursor-pointer ${
                overlayEnabled
                  ? "border-[#FF6A00] bg-[#FF6A00] text-white"
                  : "border-white/25 bg-[#161619] text-transparent"
              }`}
            >
              <Check className="size-3" strokeWidth={3} />
            </button>
            <div className="text-xs leading-snug text-zinc-300">
              <span className="font-medium text-white">
                In-game edge sidebar
              </span>{" "}
              — slim floating handle docked to the right screen edge. Drag up or
              down; click to pop open live FPS &amp; recording controls.
            </div>
          </label>

          <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-white/[0.08] bg-[#141419] p-3.5 select-none">
            <button
              type="button"
              role="checkbox"
              aria-checked={autoLaunch}
              onClick={toggleAutoLaunch}
              className={`mt-0.5 flex size-4 shrink-0 items-center justify-center rounded border transition cursor-pointer ${
                autoLaunch
                  ? "border-[#FF6A00] bg-[#FF6A00] text-white"
                  : "border-white/25 bg-[#161619] text-transparent"
              }`}
            >
              <Check className="size-3" strokeWidth={3} />
            </button>
            <div className="text-xs leading-snug text-zinc-300">
              <span className="font-medium text-white">
                Auto-start on PC boot
              </span>{" "}
              (recommended — starts silently in Tray when cyber-cafe PC powers
              on).
            </div>
          </label>

          <button
            type="button"
            onClick={onManageGames}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-white/15 bg-[#141419] px-4 py-2.5 text-xs font-medium text-white transition hover:border-[#FF6A00] hover:bg-[#FF6A00]/10 cursor-pointer"
          >
            <SlidersHorizontal className="size-3.5 text-[#FF6A00]" />
            <span>Update Whitelisted Games</span>
          </button>
        </div>
      </div>
    </div>
  );
}
