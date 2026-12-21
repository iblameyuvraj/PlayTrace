import { useState } from "react";
import { Check, SlidersHorizontal } from "lucide-react";

interface SettingsPageProps {
  onManageGames: () => void;
}

interface CaptureSettings {
  resolution: "720p" | "1080p";
  fps: 30 | 60;
  chunkMinutes: 5 | 10;
  maxBufferGb: number;
  throttleWhileGaming: boolean;
}

const STORAGE_KEY = "playtrace_capture_settings";

function loadSettings(): CaptureSettings {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw) as CaptureSettings;
  } catch {
    // ignore
  }
  return {
    resolution: "1080p",
    fps: 30,
    chunkMinutes: 5,
    maxBufferGb: 30,
    throttleWhileGaming: true,
  };
}

export function SettingsPage({ onManageGames }: SettingsPageProps) {
  const [settings, setSettings] = useState<CaptureSettings>(loadSettings);
  const [savedNotice, setSavedNotice] = useState(false);

  const update = (patch: Partial<CaptureSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 1400);
  };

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
            Saved
          </span>
        ) : null}
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {/* Video Quality */}
        <div className="rounded-2xl border border-white/[0.08] bg-[#0d0d11] p-5 space-y-4">
          <h2 className="text-sm font-semibold text-white">Video Encoding</h2>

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
          </div>

          <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-white/[0.08] bg-[#141419] p-3.5 select-none">
            <button
              type="button"
              role="checkbox"
              aria-checked={settings.throttleWhileGaming}
              onClick={() =>
                update({ throttleWhileGaming: !settings.throttleWhileGaming })
              }
              className={`mt-0.5 flex size-4 shrink-0 items-center justify-center rounded border transition cursor-pointer ${
                settings.throttleWhileGaming
                  ? "border-[#FF6A00] bg-[#FF6A00] text-white"
                  : "border-white/25 bg-[#161619] text-transparent"
              }`}
            >
              <Check className="size-3" strokeWidth={3} />
            </button>
            <div className="text-xs leading-snug text-zinc-300">
              Pause / throttle cloud uploads while a whitelisted game is running
              to prevent ping spikes.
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
