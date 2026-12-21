import { useEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  GripHorizontal,
  Play,
  ShieldCheck,
  Square,
} from "lucide-react";
import type { RecorderStatus } from "@/vite-env";

function formatElapsed(sec: number): string {
  const s = Math.max(0, Math.floor(sec || 0));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "0 MB";
  const mb = bytes / (1024 * 1024);
  if (mb < 1024) return `${mb.toFixed(1)} MB`;
  return `${(mb / 1024).toFixed(2)} GB`;
}

export function EdgeOverlay() {
  const [status, setStatus] = useState<RecorderStatus | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [dragging, setDragging] = useState(false);

  const dragRef = useRef<{
    active: boolean;
    pointerId: number;
    startScreenY: number;
    moved: boolean;
    allowClickToggle: boolean;
  }>({
    active: false,
    pointerId: -1,
    startScreenY: 0,
    moved: false,
    allowClickToggle: false,
  });

  useEffect(() => {
    let active = true;
    window.electronAPI
      ?.getRecorderStatus?.()
      .then((next) => {
        if (active) setStatus(next);
      })
      .catch(() => {});

    const unsubStatus = window.electronAPI?.onRecorderStatus?.((next) => {
      if (active) setStatus(next);
    });
    const unsubState = window.electronAPI?.onOverlayExpanded?.((isOpen) => {
      if (active) setExpanded(isOpen);
    });

    return () => {
      active = false;
      unsubStatus?.();
      unsubState?.();
    };
  }, []);

  const toggleExpanded = (next?: boolean) => {
    const target = typeof next === "boolean" ? next : !expanded;
    setExpanded(target);
    window.electronAPI?.setOverlayExpanded?.(target).catch(() => {});
  };

  const handlePointerDown = (
    e: React.PointerEvent<HTMLElement>,
    allowClickToggle: boolean,
  ) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      active: true,
      pointerId: e.pointerId,
      startScreenY: e.screenY,
      moved: false,
      allowClickToggle,
    };
    setDragging(true);
    window.electronAPI?.overlayDragStart?.();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLElement>) => {
    const d = dragRef.current;
    if (!d.active || d.pointerId !== e.pointerId) return;
    const deltaY = e.screenY - d.startScreenY;
    if (!d.moved && Math.abs(deltaY) >= 4) {
      d.moved = true;
    }
    if (d.moved) {
      window.electronAPI?.overlayDragMove?.(deltaY);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLElement>) => {
    const d = dragRef.current;
    if (!d.active || d.pointerId !== e.pointerId) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    const wasClick = !d.moved && d.allowClickToggle;
    dragRef.current.active = false;
    setDragging(false);
    if (d.moved) {
      window.electronAPI?.overlayDragEnd?.();
    }
    if (wasClick) {
      toggleExpanded();
    }
  };

  const isRecording = status?.state === "recording";
  const isStopping = status?.state === "stopping";
  const isProbing = status?.state === "probing";
  const isError = status?.state === "error";
  const consentAccepted = Boolean(status?.consent?.accepted);
  const waitingConsent = Boolean(
    status?.detectedGame && !consentAccepted && !isRecording,
  );

  const targetFps = status?.settings?.fps ?? 60;
  const targetRes = status?.settings?.resolution ?? "1080p";
  const liveFps = status?.liveFps ?? 0;
  const speed = status?.encodingSpeed;
  const speedHealthy = speed == null || speed >= 0.98;

  const dotClass = isRecording
    ? "bg-red-500 animate-pulse shadow-[0_0_8px_rgba(239,68,68,0.8)]"
    : waitingConsent || isError
      ? "bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.65)]"
      : consentAccepted
        ? "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.6)]"
        : "bg-zinc-500";

  const statusLabel = isRecording
    ? "Recording"
    : isStopping
      ? "Saving..."
      : isProbing
        ? "Probing..."
        : isError
          ? "Error"
          : waitingConsent
            ? "Consent needed"
            : consentAccepted
              ? "Armed"
              : "Idle";

  const edgeAccentClass = isRecording
    ? "border-red-500/60"
    : waitingConsent || isError
      ? "border-amber-400/50"
      : consentAccepted
        ? "border-[#FF6A00]/60"
        : "border-white/20";

  return (
    <div className="flex h-screen w-screen items-center justify-end overflow-hidden bg-transparent select-none">
      {/* Expanded Pop-Out Floating Card */}
      {expanded ? (
        <div
          className={`mr-1.5 flex w-[262px] flex-col overflow-hidden rounded-2xl border bg-[#0b0b0f]/95 shadow-[0_14px_38px_rgba(0,0,0,0.65)] backdrop-blur-xl ${
            isRecording
              ? "border-red-500/40"
              : waitingConsent
                ? "border-amber-500/35"
                : "border-white/15"
          }`}
        >
          {/* Draggable Pop Header */}
          <div
            onPointerDown={(e) => handlePointerDown(e, false)}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            title="Drag up or down"
            className={`flex items-center justify-between border-b border-white/[0.08] bg-white/[0.03] px-3 py-2 ${
              dragging ? "cursor-grabbing" : "cursor-grab"
            }`}
          >
            <div className="flex min-w-0 items-center gap-2">
              <span className={`size-2 shrink-0 rounded-full ${dotClass}`} />
              <span className="truncate font-mono text-[10.5px] font-semibold uppercase tracking-wider text-white">
                {statusLabel}
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <GripHorizontal className="size-3.5 text-zinc-500" />
              <button
                type="button"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => toggleExpanded(false)}
                aria-label="Collapse sidebar"
                title="Collapse"
                className="grid size-6 place-items-center rounded-md text-zinc-400 transition hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <ChevronRight className="size-3.5" />
              </button>
            </div>
          </div>

          {/* Body */}
          <div className="space-y-3 p-3.5">
            {/* Game / Focus Line */}
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-white">
                  {isRecording
                    ? status?.activeGame?.name || "Recording Session"
                    : status?.detectedGame?.name || "PlayTrace"}
                </p>
                <p className="truncate font-mono text-[10px] text-zinc-400">
                  {isRecording
                    ? `${targetRes} • ${status?.encoder || "GPU"}`
                    : waitingConsent
                      ? "Accept consent to record"
                      : status?.activeWindowExe
                        ? `Focus: ${status.activeWindowExe}`
                        : "Watching games..."}
                </p>
              </div>
              {isRecording ? (
                <span className="shrink-0 rounded-md bg-red-500/15 px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-red-300">
                  {formatElapsed(status?.elapsedSec ?? 0)}
                </span>
              ) : (
                <span className="shrink-0 rounded-md bg-white/[0.06] px-1.5 py-0.5 font-mono text-[10px] text-zinc-300">
                  {targetRes}
                </span>
              )}
            </div>

            {/* Live Stats Grid */}
            <div className="grid grid-cols-2 gap-2 rounded-xl border border-white/[0.07] bg-black/40 p-2.5 font-mono">
              <div>
                <p className="text-[9px] uppercase tracking-wider text-zinc-500">
                  FPS
                </p>
                <p className="text-sm font-semibold text-white">
                  {isRecording ? liveFps.toFixed(1) : "--"}
                  <span className="text-[10px] font-normal text-zinc-500">
                    /{targetFps}
                  </span>
                </p>
              </div>

              <div>
                <p className="text-[9px] uppercase tracking-wider text-zinc-500">
                  Speed
                </p>
                <p
                  className={`text-sm font-semibold ${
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
                <p className="text-[9px] uppercase tracking-wider text-zinc-500">
                  CPU (S / R)
                </p>
                <p className="text-[11px] font-medium text-zinc-200">
                  {Math.round(status?.systemCpuPct ?? 0)}% /{" "}
                  {(status?.recorderCpuPct ?? 0).toFixed(1)}%
                </p>
              </div>

              <div>
                <p className="text-[9px] uppercase tracking-wider text-zinc-500">
                  Encoder
                </p>
                <p className="truncate text-[11px] font-medium text-zinc-200">
                  {status?.encoder || "unprobed"}
                </p>
              </div>

              <div>
                <p className="text-[9px] uppercase tracking-wider text-zinc-500">
                  Queue
                </p>
                <p className="text-[11px] font-medium text-zinc-200">
                  {formatBytes(status?.pendingUploadBytes ?? 0)}
                </p>
              </div>

              <div>
                <p className="text-[9px] uppercase tracking-wider text-zinc-500">
                  Free Disk
                </p>
                <p className="text-[11px] font-medium text-zinc-200">
                  {status?.freeDiskGb != null
                    ? `${status.freeDiskGb} GB`
                    : "--"}
                </p>
              </div>
            </div>

            {status?.lastError || status?.alert ? (
              <p className="line-clamp-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 font-mono text-[9.5px] text-amber-200">
                {status.alert || status.lastError}
              </p>
            ) : null}

            {/* Quick Actions */}
            <div className="flex items-center gap-2">
              {isRecording ? (
                <button
                  type="button"
                  onClick={() => window.electronAPI?.stopRecording?.()}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-red-500/45 bg-red-500/20 py-2 text-[11px] font-semibold text-red-100 transition hover:bg-red-500/30 cursor-pointer"
                >
                  <Square className="size-3 fill-current" />
                  <span>Stop</span>
                </button>
              ) : consentAccepted ? (
                <button
                  type="button"
                  onClick={() => window.electronAPI?.startTestRecording?.()}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#FF6A00] py-2 text-[11px] font-semibold text-white transition hover:bg-[#e55f00] cursor-pointer"
                >
                  <Play className="size-3 fill-current" />
                  <span>Record</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => window.electronAPI?.showMainWindow?.()}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-amber-400/45 bg-amber-500/15 py-2 text-[11px] font-semibold text-amber-100 transition hover:bg-amber-500/25 cursor-pointer"
                >
                  <ShieldCheck className="size-3.5" />
                  <span>Consent</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => window.electronAPI?.showMainWindow?.()}
                title="Open PlayTrace Dashboard"
                className="flex items-center justify-center gap-1 rounded-lg border border-white/15 bg-white/[0.05] px-2.5 py-2 text-[11px] font-medium text-zinc-200 transition hover:border-white/30 hover:text-white cursor-pointer"
              >
                <ExternalLink className="size-3.5" />
                <span>App</span>
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Edge-Docked Slim Handle (glued flush to right edge of screen) */}
      <button
        type="button"
        onPointerDown={(e) => handlePointerDown(e, true)}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        aria-label={expanded ? "Close PlayTrace overlay" : "Open PlayTrace overlay"}
        title="Click to toggle • Drag up/down to move"
        className={`flex h-[104px] w-[28px] shrink-0 flex-col items-center justify-center gap-2 rounded-l-xl border-y border-l bg-[#0b0b0f]/92 backdrop-blur-xl transition-colors ${edgeAccentClass} ${
          dragging ? "cursor-grabbing bg-[#16161d]" : "cursor-grab hover:bg-[#14141b]"
        }`}
      >
        <span className={`size-2 shrink-0 rounded-full ${dotClass}`} />
        {expanded ? (
          <ChevronRight className="size-3.5 text-zinc-300" />
        ) : (
          <ChevronLeft className="size-3.5 text-zinc-300" />
        )}
        <span className="font-mono text-[9px] font-semibold leading-none text-zinc-300">
          {isRecording
            ? Math.round(liveFps || targetFps)
            : consentAccepted
              ? "PT"
              : "••"}
        </span>
      </button>
    </div>
  );
}
