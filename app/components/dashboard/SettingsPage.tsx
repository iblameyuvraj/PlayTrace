import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowRight,
  Check,
  ChevronDown,
  Monitor,
  Moon,
  Palette,
  RotateCcw,
  ScrollText,
  SlidersHorizontal,
  Sparkles,
  Sun,
} from "lucide-react";
import { LogsPage } from "@/components/dashboard/LogsPage";
import { ColorPickerPopover } from "@/components/ui/ColorPicker";
import { ToggleSwitch } from "@/components/ui/ToggleSwitch";
import {
  DEFAULT_DARK_ACCENT,
  DEFAULT_LIGHT_ACCENT,
  PREDEFINED_THEMES,
  getLuminance,
  getPredefinedTheme,
  inferToneFromBg,
  type ActiveThemeId,
  type CustomThemeTokens,
  type PredefinedThemeId,
  type ResolvedTone,
  type ThemePreference,
} from "@/lib/appColor";
import { cn } from "@/lib/utils";
import type { CaptureSettings } from "@/vite-env";

export type { ThemePreference };

interface SettingsPageProps {
  onManageGames: () => void;
  activeThemeId: ActiveThemeId;
  themePreference: ThemePreference;
  resolvedTone: ResolvedTone;
  customTheme: CustomThemeTokens;
  recentColors: string[];
  onSelectDefaultTheme: (pref: ThemePreference) => void;
  onSelectPredefinedTheme: (id: PredefinedThemeId) => void;
  onSelectCustomTheme: () => void;
  onUpdateCustomToken: (
    key: keyof CustomThemeTokens,
    value: string,
    commit?: boolean,
  ) => void;
  onResetCustomTheme: () => void;
  onAutoContrastCustomTheme: () => void;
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

const CUSTOM_COLOR_FIELDS: {
  key: keyof CustomThemeTokens;
  label: string;
  hint: string;
}[] = [
  { key: "primary", label: "Primary Accent", hint: "Buttons, active tabs & logo" },
  { key: "bg", label: "App Background", hint: "Main window canvas" },
  { key: "surface", label: "Card Surface", hint: "Cards, sidebar & panels" },
  { key: "border", label: "Border", hint: "Card & divider outlines" },
  { key: "textPrimary", label: "Primary Text", hint: "Headings & main labels" },
  { key: "textMuted", label: "Muted Text", hint: "Subtitles & secondary info" },
];

export function SettingsPage({
  onManageGames,
  activeThemeId,
  themePreference,
  resolvedTone,
  customTheme,
  recentColors,
  onSelectDefaultTheme,
  onSelectPredefinedTheme,
  onSelectCustomTheme,
  onUpdateCustomToken,
  onResetCustomTheme,
  onAutoContrastCustomTheme,
}: SettingsPageProps) {
  const [settings, setSettings] = useState<CaptureSettings>(loadSettings);
  const [savedNotice, setSavedNotice] = useState(false);
  const [overlayEnabled, setOverlayEnabled] = useState(true);
  const [autoLaunch, setAutoLaunch] = useState(true);
  const [themesOpen, setThemesOpen] = useState(false);
  const [showLogsPage, setShowLogsPage] = useState(false);

  const customTone = inferToneFromBg(customTheme.bg);
  const customContrastDelta = Math.abs(
    getLuminance(customTheme.bg) - getLuminance(customTheme.textPrimary),
  );
  const lowCustomContrast = customContrastDelta < 85;

  const activePreset = getPredefinedTheme(activeThemeId);
  const activeThemeSummary = activePreset
    ? {
        label: `${String(activePreset.number).padStart(2, "0")} · ${activePreset.name}`,
        swatches: [
          activePreset.tokens.bg,
          activePreset.tokens.surface,
          activePreset.tokens.primary,
        ],
      }
    : activeThemeId === "custom"
      ? {
          label: "11 · Custom",
          swatches: [customTheme.bg, customTheme.surface, customTheme.primary],
        }
      : {
          label: `Default (${resolvedTone === "dark" ? "Dark" : "Light"})`,
          swatches:
            resolvedTone === "dark"
              ? ["#080809", "#0d0d11", DEFAULT_DARK_ACCENT]
              : ["#f5f4f0", "#ffffff", DEFAULT_LIGHT_ACCENT],
        };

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

  if (showLogsPage) {
    return <LogsPage onBack={() => setShowLogsPage(false)} />;
  }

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
            <p className="mb-2 text-xs text-[color:var(--pt-text-muted)]">
              Resolution
            </p>
            <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-[color:var(--pt-border)] bg-[var(--pt-panel)] p-1">
              {(["720p", "1080p"] as const).map((res) => {
                const active = settings.resolution === res;
                return (
                  <button
                    key={res}
                    type="button"
                    aria-pressed={active}
                    onClick={() => update({ resolution: res })}
                    className={`relative rounded-lg py-2 text-xs font-medium transition cursor-pointer active:scale-[0.98] ${
                      active
                        ? "bg-[color:var(--pt-accent)] text-[color:var(--pt-accent-fg)] shadow-sm font-semibold"
                        : "text-[color:var(--pt-text-muted)] hover:bg-[var(--pt-surface-active)] hover:text-[color:var(--pt-text)]"
                    }`}
                  >
                    {res}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <p className="mb-2 text-xs text-[color:var(--pt-text-muted)]">
              Frame Rate
            </p>
            <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-[color:var(--pt-border)] bg-[var(--pt-panel)] p-1">
              {([30, 60] as const).map((fps) => {
                const active = settings.fps === fps;
                return (
                  <button
                    key={fps}
                    type="button"
                    aria-pressed={active}
                    onClick={() => update({ fps })}
                    className={`relative rounded-lg py-2 text-xs font-medium transition cursor-pointer active:scale-[0.98] ${
                      active
                        ? "bg-[color:var(--pt-accent)] text-[color:var(--pt-accent-fg)] shadow-sm font-semibold"
                        : "text-[color:var(--pt-text-muted)] hover:bg-[var(--pt-surface-active)] hover:text-[color:var(--pt-text)]"
                    }`}
                  >
                    {fps} FPS
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <p className="mb-2 text-xs text-[color:var(--pt-text-muted)]">
              Chunk Interval
            </p>
            <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-[color:var(--pt-border)] bg-[var(--pt-panel)] p-1">
              {([5, 10] as const).map((mins) => {
                const active = settings.chunkMinutes === mins;
                return (
                  <button
                    key={mins}
                    type="button"
                    aria-pressed={active}
                    onClick={() => update({ chunkMinutes: mins })}
                    className={`relative rounded-lg py-2 text-xs font-medium transition cursor-pointer active:scale-[0.98] ${
                      active
                        ? "bg-[color:var(--pt-accent)] text-[color:var(--pt-accent-fg)] shadow-sm font-semibold"
                        : "text-[color:var(--pt-text-muted)] hover:bg-[var(--pt-surface-active)] hover:text-[color:var(--pt-text)]"
                    }`}
                  >
                    {mins} min
                  </button>
                );
              })}
            </div>
          </div>

          <div
            onClick={() =>
              update({
                allowSoftwareFallback: !settings.allowSoftwareFallback,
              })
            }
            className="flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-[color:var(--pt-border)] bg-[var(--pt-panel)] p-3.5 transition hover:border-[color:var(--pt-border-strong)] select-none"
          >
            <div className="text-xs leading-snug text-[color:var(--pt-text-muted)]">
              <span className="font-medium text-[color:var(--pt-text)]">
                Allow software fallback
              </span>{" "}
              (<code>libx264 -threads 2</code>). Off by default to prevent game
              FPS drops on weak CPUs.
            </div>
            <ToggleSwitch
              checked={settings.allowSoftwareFallback}
              ariaLabel="Allow software fallback"
              onChange={() =>
                update({
                  allowSoftwareFallback: !settings.allowSoftwareFallback,
                })
              }
            />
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
            <p className="mt-1.5 font-mono text-[10.5px] text-zinc-500">
              Never deletes pending uploads. Also pauses below 10 GB free disk.
            </p>
          </div>

          <div
            onClick={() =>
              update({
                pauseUploadsWhileGaming: !settings.pauseUploadsWhileGaming,
              })
            }
            className="flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-[color:var(--pt-border)] bg-[var(--pt-panel)] p-3.5 transition hover:border-[color:var(--pt-border-strong)] select-none"
          >
            <div className="text-xs leading-snug text-[color:var(--pt-text-muted)]">
              <span className="font-medium text-[color:var(--pt-text)]">
                Pause uploads while gaming
              </span>{" "}
              (recommended, prevents ping spikes while a whitelisted game is
              focused).
            </div>
            <ToggleSwitch
              checked={settings.pauseUploadsWhileGaming}
              ariaLabel="Pause uploads while gaming"
              onChange={() =>
                update({
                  pauseUploadsWhileGaming: !settings.pauseUploadsWhileGaming,
                })
              }
            />
          </div>

          <div
            onClick={toggleOverlay}
            className="flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-[color:var(--pt-border)] bg-[var(--pt-panel)] p-3.5 transition hover:border-[color:var(--pt-border-strong)] select-none"
          >
            <div className="text-xs leading-snug text-[color:var(--pt-text-muted)]">
              <span className="font-medium text-[color:var(--pt-text)]">
                In-game edge sidebar
              </span>{" "}
              — slim floating handle docked to the right screen edge. Drag up or
              down; click to pop open live FPS &amp; recording controls.
            </div>
            <ToggleSwitch
              checked={overlayEnabled}
              ariaLabel="In-game edge sidebar"
              onChange={toggleOverlay}
            />
          </div>

          <div
            onClick={toggleAutoLaunch}
            className="flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-[color:var(--pt-border)] bg-[var(--pt-panel)] p-3.5 transition hover:border-[color:var(--pt-border-strong)] select-none"
          >
            <div className="text-xs leading-snug text-[color:var(--pt-text-muted)]">
              <span className="font-medium text-[color:var(--pt-text)]">
                Auto-start on PC boot
              </span>{" "}
              (recommended — starts silently in Tray when cyber-cafe PC powers
              on).
            </div>
            <ToggleSwitch
              checked={autoLaunch}
              ariaLabel="Auto-start on PC boot"
              onChange={toggleAutoLaunch}
            />
          </div>

          <button
            type="button"
            onClick={onManageGames}
            className="group inline-flex w-full items-center justify-between rounded-full border border-[color:var(--pt-border-strong)] bg-[var(--pt-surface)] px-5 py-2.5 text-xs font-semibold text-[color:var(--pt-text)] shadow-sm transition hover:border-[color:var(--pt-accent)] hover:bg-[var(--pt-accent-soft)] active:scale-[0.99] cursor-pointer"
          >
            <span className="inline-flex items-center gap-2">
              <SlidersHorizontal className="size-3.5 text-[color:var(--pt-accent)]" />
              <span>Update Whitelisted Games</span>
            </span>
            <ArrowRight className="size-3.5 text-[color:var(--pt-text-muted)] transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-[color:var(--pt-accent)]" />
          </button>
        </div>
      </div>

      {/* Appearance & Custom Theme Section */}
      <section className="rounded-2xl border border-[color:var(--pt-border)] bg-[var(--pt-surface)] p-6">
        <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2">
                <Palette className="size-4 text-[color:var(--pt-accent)]" />
                <h2 className="text-base font-semibold text-[color:var(--pt-text)]">
                  Change Theme
                </h2>
              </div>

              <button
                type="button"
                onClick={() => setThemesOpen((prev) => !prev)}
                aria-expanded={themesOpen}
                aria-controls="theme-presets-dropdown"
                className={cn(
                  "inline-flex items-center gap-2.5 rounded-full border px-3.5 py-1.5 text-[12.5px] font-medium transition cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--pt-accent)]",
                  themesOpen
                    ? "border-[color:var(--pt-accent)] bg-[var(--pt-accent-soft)] text-[color:var(--pt-text)]"
                    : "border-[color:var(--pt-border-strong)] bg-[var(--pt-panel)] text-[color:var(--pt-text)] hover:bg-[var(--pt-surface-active)]",
                )}
              >
                <span className="flex items-center -space-x-1">
                  {activeThemeSummary.swatches.map((hex, i) => (
                    <span
                      key={i}
                      className="size-3 rounded-full ring-1 ring-black/20 dark:ring-white/20"
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </span>
                <span>{activeThemeSummary.label}</span>
                <ChevronDown
                  className={cn(
                    "size-3.5 text-[color:var(--pt-text-muted)] transition-transform duration-200",
                    themesOpen && "rotate-180 text-[color:var(--pt-accent)]",
                  )}
                />
              </button>
            </div>
            <p className="mt-1 text-xs text-[color:var(--pt-text-muted)]">
              Switch between System, Light, Dark, 10 preset themes, or craft
              your own Custom palette.
            </p>
          </div>

          {/* Default System / Light / Dark Mode Switch */}
          <div className="flex items-center gap-2">
            <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-[color:var(--pt-text-soft)]">
              Mode
            </span>
            <div
              role="group"
              aria-label="Default theme preference"
              className="inline-flex items-center rounded-full border border-[color:var(--pt-border-strong)] bg-[var(--pt-panel)] p-1"
            >
              {(
                [
                  { id: "system", label: "System", icon: Monitor },
                  { id: "light", label: "Light", icon: Sun },
                  { id: "dark", label: "Dark", icon: Moon },
                ] as const
              ).map((opt) => {
                const Icon = opt.icon;
                const active =
                  activeThemeId === "default" && themePreference === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onSelectDefaultTheme(opt.id)}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-medium transition cursor-pointer",
                      active
                        ? "bg-[color:var(--pt-accent)] text-[color:var(--pt-accent-fg)] shadow-sm"
                        : "text-[color:var(--pt-text-muted)] hover:text-[color:var(--pt-text)]",
                    )}
                  >
                    <Icon className="size-3.5" />
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Collapsible Dropdown Panel: 10 Predefined Themes + 11th Custom */}
        <AnimatePresence initial={false}>
          {themesOpen ? (
            <motion.div
              id="theme-presets-dropdown"
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              className="overflow-hidden"
            >
              <div className="mt-5 space-y-5 border-t border-[color:var(--pt-border)] px-0.5 pt-5 pb-0.5">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {PREDEFINED_THEMES.map((theme) => {
                    const selected = activeThemeId === theme.id;
                    return (
                      <button
                        key={theme.id}
                        type="button"
                        onClick={() => onSelectPredefinedTheme(theme.id)}
                        aria-pressed={selected}
                        className={cn(
                          "group relative flex flex-col gap-3 rounded-[18px] border p-3.5 text-left transition cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--pt-accent)]",
                          selected
                            ? "border-[color:var(--pt-accent)] bg-[var(--pt-accent-soft)] ring-1 ring-[color:var(--pt-accent)]"
                            : "border-[color:var(--pt-border)] bg-[var(--pt-panel)] hover:border-[color:var(--pt-border-strong)] hover:bg-[var(--pt-surface-active)]",
                        )}
                      >
                        <div
                          className="relative overflow-hidden rounded-xl border p-2.5"
                          style={{
                            backgroundColor: theme.tokens.bg,
                            borderColor: theme.tokens.border,
                          }}
                        >
                          <div className="flex items-center gap-2">
                            <div
                              className="flex h-11 w-7 shrink-0 flex-col justify-between rounded-md border p-1"
                              style={{
                                backgroundColor: theme.tokens.surface,
                                borderColor: theme.tokens.border,
                              }}
                            >
                              <span
                                className="size-2 rounded-full"
                                style={{ backgroundColor: theme.tokens.primary }}
                              />
                              <div className="space-y-1">
                                <span
                                  className="block h-1 w-full rounded-full opacity-40"
                                  style={{
                                    backgroundColor: theme.tokens.textMuted,
                                  }}
                                />
                                <span
                                  className="block h-1 w-3/4 rounded-full opacity-30"
                                  style={{
                                    backgroundColor: theme.tokens.textMuted,
                                  }}
                                />
                              </div>
                            </div>

                            <div
                              className="flex h-11 flex-1 flex-col justify-between rounded-md border px-2 py-1.5"
                              style={{
                                backgroundColor: theme.tokens.surface,
                                borderColor: theme.tokens.border,
                              }}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span
                                  className="h-1.5 w-12 rounded-full"
                                  style={{
                                    backgroundColor: theme.tokens.textPrimary,
                                  }}
                                />
                                <div className="flex items-center gap-1">
                                  <span
                                    className="size-1.5 rounded-full"
                                    style={{
                                      backgroundColor: theme.tokens.success,
                                    }}
                                  />
                                  <span
                                    className="size-1.5 rounded-full"
                                    style={{
                                      backgroundColor: theme.tokens.warning,
                                    }}
                                  />
                                  <span
                                    className="size-1.5 rounded-full"
                                    style={{
                                      backgroundColor: theme.tokens.danger,
                                    }}
                                  />
                                </div>
                              </div>

                              <div className="flex items-center justify-between gap-2">
                                <span
                                  className="h-1.5 w-16 rounded-full opacity-65"
                                  style={{
                                    backgroundColor: theme.tokens.textMuted,
                                  }}
                                />
                                <span
                                  className="h-3 w-7 rounded-full"
                                  style={{
                                    backgroundColor: theme.tokens.primary,
                                  }}
                                />
                              </div>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="font-mono text-[10.5px] text-[color:var(--pt-text-soft)]">
                                {String(theme.number).padStart(2, "0")}
                              </span>
                              <span className="truncate text-[13.5px] font-semibold text-[color:var(--pt-text)]">
                                {theme.name}
                              </span>
                            </div>
                            <p className="mt-0.5 truncate text-[11.5px] text-[color:var(--pt-text-muted)]">
                              {theme.tagline}
                            </p>
                          </div>

                          <div className="flex shrink-0 items-center gap-1.5">
                            <span className="rounded-full border border-[color:var(--pt-border)] bg-[var(--pt-surface)] px-2 py-0.5 font-mono text-[10px] uppercase text-[color:var(--pt-text-soft)]">
                              {theme.tone}
                            </span>
                            {selected ? (
                              <span className="grid size-5 place-items-center rounded-full bg-[color:var(--pt-accent)] text-[color:var(--pt-accent-fg)]">
                                <Check className="size-3" strokeWidth={3} />
                              </span>
                            ) : null}
                          </div>
                        </div>
                      </button>
                    );
                  })}

                  {/* 11th Theme Card: Custom */}
                  <button
                    type="button"
                    onClick={onSelectCustomTheme}
                    aria-pressed={activeThemeId === "custom"}
                    className={cn(
                      "group relative flex flex-col gap-3 rounded-[18px] border p-3.5 text-left transition cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--pt-accent)]",
                      activeThemeId === "custom"
                        ? "border-[color:var(--pt-accent)] bg-[var(--pt-accent-soft)] ring-1 ring-[color:var(--pt-accent)]"
                        : "border-dashed border-[color:var(--pt-border-strong)] bg-[var(--pt-panel)] hover:border-[color:var(--pt-accent)]/60 hover:bg-[var(--pt-surface-active)]",
                    )}
                  >
                    <div
                      className="relative overflow-hidden rounded-xl border p-2.5"
                      style={{
                        backgroundColor: customTheme.bg,
                        borderColor: customTheme.border,
                      }}
                    >
                      <div className="flex items-center gap-2">
                        <div
                          className="flex h-11 w-7 shrink-0 flex-col justify-between rounded-md border p-1"
                          style={{
                            backgroundColor: customTheme.surface,
                            borderColor: customTheme.border,
                          }}
                        >
                          <span
                            className="size-2.5 rounded-full"
                            style={{
                              background:
                                "conic-gradient(from 0deg, #ef4444, #f59e0b, #10b981, #3b82f6, #8b5cf6, #ec4899, #ef4444)",
                            }}
                          />
                          <div className="space-y-1">
                            <span
                              className="block h-1 w-full rounded-full opacity-40"
                              style={{ backgroundColor: customTheme.textMuted }}
                            />
                            <span
                              className="block h-1 w-3/4 rounded-full opacity-30"
                              style={{ backgroundColor: customTheme.textMuted }}
                            />
                          </div>
                        </div>

                        <div
                          className="flex h-11 flex-1 flex-col justify-between rounded-md border px-2 py-1.5"
                          style={{
                            backgroundColor: customTheme.surface,
                            borderColor: customTheme.border,
                          }}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className="h-1.5 w-12 rounded-full"
                              style={{
                                backgroundColor: customTheme.textPrimary,
                              }}
                            />
                            <Sparkles
                              className="size-3"
                              style={{ color: customTheme.primary }}
                            />
                          </div>
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className="h-1.5 w-16 rounded-full opacity-65"
                              style={{ backgroundColor: customTheme.textMuted }}
                            />
                            <span
                              className="h-3 w-7 rounded-full"
                              style={{ backgroundColor: customTheme.primary }}
                            />
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-[10.5px] text-[color:var(--pt-text-soft)]">
                            11
                          </span>
                          <span className="truncate text-[13.5px] font-semibold text-[color:var(--pt-text)]">
                            Custom
                          </span>
                        </div>
                        <p className="mt-0.5 truncate text-[11.5px] text-[color:var(--pt-text-muted)]">
                          Pick every app color manually
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        <span className="rounded-full border border-[color:var(--pt-border)] bg-[var(--pt-surface)] px-2 py-0.5 font-mono text-[10px] uppercase text-[color:var(--pt-text-soft)]">
                          {customTone}
                        </span>
                        {activeThemeId === "custom" ? (
                          <span className="grid size-5 place-items-center rounded-full bg-[color:var(--pt-accent)] text-[color:var(--pt-accent-fg)]">
                            <Check className="size-3" strokeWidth={3} />
                          </span>
                        ) : null}
                      </div>
                    </div>
                  </button>
                </div>

                {/* Custom Theme Color Picker Panel */}
                {activeThemeId === "custom" ? (
                  <div className="space-y-4 rounded-[18px] border border-[color:var(--pt-border-strong)] bg-[var(--pt-panel)] p-4 sm:p-5">
                    <div className="flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center">
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="text-[14px] font-semibold text-[color:var(--pt-text)]">
                            Custom Palette
                          </h3>
                          <span className="rounded-full bg-[var(--pt-accent-soft)] px-2 py-0.5 font-mono text-[10.5px] uppercase text-[color:var(--pt-accent)]">
                            {resolvedTone} mode detected
                          </span>
                        </div>
                        <p className="mt-0.5 text-[12.5px] text-[color:var(--pt-text-muted)]">
                          Click any swatch below to customize using the color
                          picker.
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {lowCustomContrast ? (
                          <button
                            type="button"
                            onClick={onAutoContrastCustomTheme}
                            className="inline-flex items-center gap-1.5 rounded-full border border-[color:var(--pt-accent)]/40 bg-[var(--pt-accent-soft)] px-3 py-1.5 text-[12px] font-medium text-[color:var(--pt-accent)] transition hover:brightness-110 cursor-pointer"
                          >
                            <Sparkles className="size-3.5" />
                            <span>Auto-contrast text</span>
                          </button>
                        ) : null}

                        <button
                          type="button"
                          onClick={onResetCustomTheme}
                          className="inline-flex items-center gap-1.5 rounded-full border border-[color:var(--pt-border-strong)] bg-[var(--pt-surface)] px-3 py-1.5 text-[12px] font-medium text-[color:var(--pt-text-medium)] transition hover:bg-[var(--pt-surface-active)] hover:text-[color:var(--pt-text)] cursor-pointer"
                        >
                          <RotateCcw className="size-3.5" />
                          <span>Reset Custom</span>
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                      {CUSTOM_COLOR_FIELDS.map((field, index) => (
                        <div
                          key={field.key}
                          className="flex flex-col justify-between gap-2.5 rounded-[14px] border border-[color:var(--pt-border)] bg-[var(--pt-surface)] p-3.5"
                        >
                          <div>
                            <p className="text-[13px] font-medium text-[color:var(--pt-text)]">
                              {field.label}
                            </p>
                            <p className="text-[11.5px] text-[color:var(--pt-text-muted)]">
                              {field.hint}
                            </p>
                          </div>

                          <ColorPickerPopover
                            align={index % 3 === 2 ? "end" : "start"}
                            side="bottom"
                            value={customTheme[field.key]}
                            onValueChange={(val) =>
                              onUpdateCustomToken(field.key, val, false)
                            }
                            onValueCommit={(val) =>
                              onUpdateCustomToken(field.key, val, true)
                            }
                            recentColors={recentColors}
                            triggerClassName="w-full border border-[color:var(--pt-border-strong)]"
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null}
              </div>
            </motion.div>
          ) : null}
        </AnimatePresence>
      </section>

      {/* System Logs Navigation Card */}
      <div className="flex flex-col items-start justify-between gap-4 rounded-2xl border border-[color:var(--pt-border)] bg-[var(--pt-surface)] p-6 sm:flex-row sm:items-center">
        <div className="flex items-start gap-3.5">
          <div className="grid size-10 shrink-0 place-items-center rounded-xl border border-[color:var(--pt-border)] bg-[var(--pt-panel)] text-[color:var(--pt-accent)]">
            <ScrollText className="size-5" />
          </div>
          <div>
            <h3 className="text-[15px] font-semibold text-[color:var(--pt-text)]">
              System &amp; Error Logs
            </h3>
            <p className="mt-0.5 text-xs text-[color:var(--pt-text-muted)]">
              Inspect color-coded runtime events, filter priority errors, or
              clear local log history.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowLogsPage(true)}
          className="inline-flex shrink-0 items-center gap-2 rounded-full border border-[color:var(--pt-border-strong)] bg-[var(--pt-panel)] px-4 py-2 text-xs font-medium text-[color:var(--pt-text)] transition hover:bg-[var(--pt-surface-active)] cursor-pointer"
        >
          <span>View Logs</span>
          <ArrowRight className="size-3.5" />
        </button>
      </div>
    </div>
  );
}
