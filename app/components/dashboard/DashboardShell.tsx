import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import {
  Film,
  Home,
  Info,
  LockKeyhole,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  Square,
} from "lucide-react";
import type { RecorderStatus } from "@/vite-env";

export type DashboardTab = "home" | "recordings" | "settings" | "about";

interface DashboardShellProps {
  activeTab: DashboardTab;
  onTabChange: (tab: DashboardTab) => void;
  cafeName: string;
  onLockApp: () => void;
  children: ReactNode;
}

const NAV_ITEMS: {
  id: DashboardTab;
  label: string;
  icon: typeof Home;
}[] = [
  { id: "home", label: "Home", icon: Home },
  { id: "recordings", label: "Previous Recordings", icon: Film },
  { id: "settings", label: "Settings", icon: Settings },
  { id: "about", label: "About", icon: Info },
];

function formatElapsed(sec: number): string {
  const s = Math.max(0, Math.floor(sec || 0));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
}

export function DashboardShell({
  activeTab,
  onTabChange,
  cafeName,
  onLockApp,
  children,
}: DashboardShellProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [status, setStatus] = useState<RecorderStatus | null>(null);

  useEffect(() => {
    let active = true;
    window.electronAPI
      ?.getRecorderStatus?.()
      .then((next) => {
        if (active) setStatus(next);
      })
      .catch(() => {});

    const unsub = window.electronAPI?.onRecorderStatus?.((next) => {
      if (active) setStatus(next);
    });
    return () => {
      active = false;
      unsub?.();
    };
  }, []);

  const isRecording = status?.state === "recording";
  const isStopping = status?.state === "stopping";
  const isProbing = status?.state === "probing";
  const isError = status?.state === "error";
  const isWatcherActive = Boolean(status?.watcherActive);

  const targetFps = status?.settings?.fps ?? 60;
  const targetRes = status?.settings?.resolution ?? "1080p";
  const liveFps = status?.liveFps ?? 0;
  const speed = status?.encodingSpeed;
  const speedHealthy = speed == null || speed >= 0.98;

  const statusDotClass = isRecording
    ? "bg-red-500 animate-pulse"
    : isError
      ? "bg-amber-400"
      : isWatcherActive
        ? "bg-emerald-400"
        : "bg-zinc-500";

  const statusTitle = isRecording
    ? "Recording"
    : isStopping
      ? "Saving..."
      : isProbing
        ? "Probing..."
        : isError
          ? "Error"
          : isWatcherActive
            ? "Armed"
            : "Idle";

  const handleQuickStop = () => {
    window.electronAPI?.stopRecording?.().catch(() => {});
  };

  return (
    <div className="pt-themed-app flex min-h-screen w-full flex-col bg-[#080809] text-white">
      {/* Slim draggable window titlebar */}
      <header
        className="sticky top-0 z-40 flex h-9 w-full shrink-0 select-none items-center justify-between border-b border-[color:var(--pt-border)] bg-[var(--pt-surface)] px-4 backdrop-blur-md"
        style={{ WebkitAppRegion: "drag" } as CSSProperties}
      >
        <div className="flex items-center gap-2 pl-[68px]">
          <span
            className={`inline-block size-1.5 rounded-full ${
              isRecording ? "bg-red-500 animate-pulse" : "bg-[color:var(--pt-accent)]"
            }`}
          />
          <span className="font-mono text-[11px] font-medium tracking-wider text-[color:var(--pt-text-muted)]">
            PlayTrace
          </span>
          {isRecording ? (
            <span className="ml-1 rounded bg-red-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-red-400">
              REC {formatElapsed(status?.elapsedSec ?? 0)} •{" "}
              {liveFps > 0 ? `${liveFps} fps` : `${targetFps} fps`}
            </span>
          ) : null}
        </div>

        <div
          className="flex items-center gap-2.5"
          style={{ WebkitAppRegion: "no-drag" } as CSSProperties}
        >
          <span className="font-mono text-[10.5px] text-[color:var(--pt-text-muted)]">
            {cafeName}
          </span>
          <button
            type="button"
            onClick={onLockApp}
            title="Lock PlayTrace"
            className="inline-flex h-6 items-center gap-1 rounded-full border border-[color:var(--pt-border-strong)] bg-[var(--pt-surface-active)] px-2.5 font-mono text-[10px] font-medium text-[color:var(--pt-text)] transition hover:border-[color:var(--pt-accent)] cursor-pointer"
          >
            <LockKeyhole className="size-3 text-[color:var(--pt-accent)]" />
            <span>Lock</span>
          </button>
        </div>
      </header>

      <div className="flex flex-1 min-h-0">
        {/* Toggleable Collapsible Sidebar */}
        <aside
          className={`flex shrink-0 flex-col border-r border-[color:var(--pt-border)] bg-[var(--pt-panel)] p-3 transition-[width] duration-200 ease-out ${
            collapsed ? "w-[72px]" : "w-64"
          }`}
        >
          {/* Top Sidebar: ONLY Logo + Collapse Toggle */}
          <div
            className={`mb-6 flex items-center pt-1 ${
              collapsed ? "justify-center" : "justify-between px-1.5"
            }`}
          >
            {!collapsed ? (
              <img
                src="./icon.ico"
                alt="PlayTrace Logo"
                draggable={false}
                className="h-9 w-9 object-contain"
              />
            ) : null}

            <button
              type="button"
              onClick={() => setCollapsed((c) => !c)}
              aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              className="grid size-8 shrink-0 place-items-center rounded-lg border border-[color:var(--pt-border-strong)] bg-[var(--pt-surface-active)] text-[color:var(--pt-text-muted)] transition hover:text-[color:var(--pt-text)] cursor-pointer"
            >
              {collapsed ? (
                <PanelLeftOpen className="size-4" />
              ) : (
                <PanelLeftClose className="size-4" />
              )}
            </button>
          </div>

          {/* Navigation Items */}
          <nav className="space-y-1.5">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onTabChange(item.id)}
                  title={collapsed ? item.label : undefined}
                  className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-[13px] font-medium transition cursor-pointer ${
                    collapsed ? "justify-center px-0" : ""
                  } ${
                    active
                      ? "bg-[var(--pt-accent-soft)] text-[color:var(--pt-text)] ring-1 ring-[color:var(--pt-accent)]/45"
                      : "text-[color:var(--pt-text-muted)] hover:bg-[var(--pt-surface-active)] hover:text-[color:var(--pt-text)]"
                  }`}
                >
                  <Icon
                    className={`size-4 shrink-0 ${
                      active ? "text-[color:var(--pt-accent)]" : "text-[color:var(--pt-text-muted)]"
                    }`}
                  />
                  {!collapsed ? (
                    <span className="truncate">{item.label}</span>
                  ) : null}
                </button>
              );
            })}
          </nav>

          {/* Live Recording Status & Telemetry Card */}
          <div className="mt-auto pt-4">
            {collapsed ? (
              <div
                title={`${statusTitle}${isRecording ? ` • ${liveFps || targetFps} fps • ${formatElapsed(status?.elapsedSec ?? 0)}` : ""}`}
                className="flex flex-col items-center gap-1.5 rounded-xl border border-white/[0.08] bg-[#111116] py-2.5"
              >
                <span className={`size-2.5 rounded-full ${statusDotClass}`} />
                <span className="font-mono text-[9.5px] text-zinc-400">
                  {isRecording
                    ? `${Math.round(liveFps || targetFps)}`
                    : statusTitle === "Armed"
                      ? "ARM"
                      : "OFF"}
                </span>
              </div>
            ) : (
              <div
                className={`rounded-2xl border p-3.5 transition ${
                  isRecording
                    ? "border-red-500/35 bg-red-500/[0.06]"
                    : isError
                      ? "border-amber-500/30 bg-amber-500/[0.05]"
                      : "border-white/[0.08] bg-[#111116]"
                }`}
              >
                {/* Status Header */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      className={`size-2 shrink-0 rounded-full ${statusDotClass}`}
                    />
                    <span className="truncate font-mono text-[10.5px] font-semibold uppercase tracking-wider text-white">
                      {statusTitle}
                    </span>
                  </div>
                  {isRecording ? (
                    <span className="shrink-0 font-mono text-[10.5px] text-red-300">
                      {formatElapsed(status?.elapsedSec ?? 0)}
                    </span>
                  ) : (
                    <span className="shrink-0 font-mono text-[10px] text-zinc-500">
                      {targetRes}
                    </span>
                  )}
                </div>

                {/* Active or Detected Game */}
                {isRecording && status?.activeGame ? (
                  <p className="mt-1.5 truncate text-xs font-medium text-white">
                    {status.activeGame.name}
                  </p>
                ) : status?.detectedGame ? (
                  <p className="mt-1.5 truncate text-[11px] text-emerald-300">
                    {status.detectedGame.name} detected — starting...
                  </p>
                ) : (
                  <p className="mt-1.5 truncate font-mono text-[10.5px] text-zinc-500">
                    {status?.activeWindowExe
                      ? `Focus: ${status.activeWindowExe}`
                      : status?.watcherActive
                        ? "Watching foreground..."
                        : "Watcher idle"}
                  </p>
                )}

                {/* Metrics Grid */}
                <div className="mt-3 grid grid-cols-2 gap-2 border-t border-white/[0.06] pt-2.5 font-mono text-[10.5px]">
                  <div>
                    <p className="text-[9.5px] uppercase text-zinc-500">FPS</p>
                    <p className="font-semibold text-white">
                      {isRecording ? liveFps.toFixed(1) : "--"}
                      <span className="font-normal text-zinc-500">
                        /{targetFps}
                      </span>
                    </p>
                  </div>

                  <div>
                    <p className="text-[9.5px] uppercase text-zinc-500">
                      Speed
                    </p>
                    <p
                      className={`font-semibold ${
                        speed == null
                          ? "text-zinc-400"
                          : speedHealthy
                            ? "text-emerald-300"
                            : "text-amber-300"
                      }`}
                    >
                      {speed != null ? `${speed.toFixed(2)}x` : "--"}
                    </p>
                  </div>

                  <div>
                    <p className="text-[9.5px] uppercase text-zinc-500">
                      Encoder
                    </p>
                    <p className="truncate font-medium text-zinc-200">
                      {status?.encoder || "unprobed"}
                    </p>
                  </div>

                  <div>
                    <p className="text-[9.5px] uppercase text-zinc-500">
                      CPU (S/R)
                    </p>
                    <p className="font-medium text-zinc-200">
                      {Math.round(status?.systemCpuPct ?? 0)}%/
                      {(status?.recorderCpuPct ?? 0).toFixed(1)}%
                    </p>
                  </div>
                </div>

                {/* Quick Stop / Queue Footer */}
                {isRecording ? (
                  <button
                    type="button"
                    onClick={handleQuickStop}
                    className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-lg border border-red-500/40 bg-red-500/15 py-1.5 text-[11px] font-semibold text-red-200 transition hover:bg-red-500/25 cursor-pointer"
                  >
                    <Square className="size-2.5 fill-current" />
                    <span>Stop Recording</span>
                  </button>
                ) : (status?.upload?.readyCount ?? 0) > 0 ? (
                  <div className="mt-2.5 flex items-center justify-between border-t border-white/[0.06] pt-2 font-mono text-[10px] text-zinc-400">
                    <span>Queue</span>
                    <span className="text-zinc-200">
                      {status?.upload?.readyCount} pending
                    </span>
                  </div>
                ) : null}
              </div>
            )}
          </div>
        </aside>

        {/* Main Content Pane */}
        <main className="min-w-0 flex-1 overflow-y-auto bg-[#080809] p-6 sm:p-8">
          <div className="mx-auto w-full max-w-5xl">{children}</div>
        </main>
      </div>
    </div>
  );
}
