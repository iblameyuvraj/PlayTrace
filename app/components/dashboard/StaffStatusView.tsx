import { useCallback, useEffect, useMemo, useState, type CSSProperties } from "react";
import {
  CheckCircle2,
  Clock,
  HardDrive,
  LockKeyhole,
  RefreshCw,
  UploadCloud,
  Wifi,
  WifiOff,
} from "lucide-react";
import { AppLogo } from "@/components/ui/AppLogo";
import { collectSystemInfo, type SystemInfoPayload } from "@/lib/systemInfo";
import type { ProfileRecord } from "@/components/supabase/profiles";
import type {
  LocalRecordingItem,
  NetworkSignalInfo,
  RecorderStatus,
} from "@/vite-env";

interface StaffStatusViewProps {
  profile: ProfileRecord;
  onLockApp: () => void;
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "0 MB";
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(1)} MB`;
  return `${(mb / 1024).toFixed(2)} GB`;
}

function formatDuration(sec?: number | null): string {
  if (!sec || sec <= 0) return "--";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function getBrowserDownlink(): string | null {
  const nav = navigator as Navigator & {
    connection?: { downlink?: number; effectiveType?: string };
  };
  if (nav.connection?.downlink && Number.isFinite(nav.connection.downlink)) {
    return `${nav.connection.downlink} Mbps (${nav.connection.effectiveType || "link"})`;
  }
  return null;
}

export function StaffStatusView({ profile, onLockApp }: StaffStatusViewProps) {
  const [status, setStatus] = useState<RecorderStatus | null>(null);
  const [sysInfo, setSysInfo] = useState<SystemInfoPayload | null>(
    profile.system_info ?? null,
  );
  const [recordings, setRecordings] = useState<LocalRecordingItem[]>([]);
  const [appIconMap, setAppIconMap] = useState<Record<string, string>>({});
  const [signal, setSignal] = useState<NetworkSignalInfo>({
    online: navigator.onLine,
    rttMs: null,
    bars: navigator.onLine ? 3 : 0,
    label: navigator.onLine ? "Good" : "Offline",
  });
  const [refreshing, setRefreshing] = useState(false);

  const loadAll = useCallback(async () => {
    setRefreshing(true);
    try {
      const [recStatus, recList, netSignal, info] = await Promise.all([
        window.electronAPI?.getRecorderStatus?.().catch(() => null),
        window.electronAPI?.listRecordings?.().catch(() => null),
        window.electronAPI?.checkNetworkSignal?.().catch(() => null),
        collectSystemInfo().catch(() => null),
      ]);

      if (recStatus) setStatus(recStatus);
      if (recList?.items) setRecordings(recList.items);
      if (netSignal) setSignal(netSignal);
      if (info) setSysInfo(info);
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
    const unsub = window.electronAPI?.onRecorderStatus?.((next) => {
      setStatus(next);
    });
    const id = window.setInterval(() => {
      loadAll();
    }, 6000);
    return () => {
      unsub?.();
      window.clearInterval(id);
    };
  }, [loadAll]);

  // Resolve app logos for queued recordings
  useEffect(() => {
    if (!window.electronAPI?.resolveAppIcons) return;
    const targets = [
      ...(profile.selected_apps ?? []).map((a) => ({
        id: a.id,
        name: a.name,
        path: a.path,
      })),
      ...recordings.map((r) => ({ id: r.gameId, name: r.gameName })),
    ];
    if (targets.length === 0) return;

    let active = true;
    window.electronAPI
      .resolveAppIcons(targets)
      .then((map) => {
        if (!active || !map) return;
        const normalized: Record<string, string> = {};
        for (const [k, v] of Object.entries(map)) {
          normalized[k] = v;
          normalized[k.toLowerCase()] = v;
        }
        setAppIconMap(normalized);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [profile.selected_apps, recordings]);

  const queuedItems = useMemo(
    () =>
      recordings.filter(
        (r) => r.status === "pending_upload" || r.status === "recording",
      ),
    [recordings],
  );

  const uploadedCount = useMemo(
    () => recordings.filter((r) => r.status === "uploaded").length,
    [recordings],
  );

  const maxBufferGb = status?.settings?.maxBufferGb || 30;
  const maxBufferBytes = maxBufferGb * 1024 ** 3;
  const totalBufferBytes = status?.totalBufferBytes ?? 0;
  const bufferUsedPct = Math.min(
    100,
    Math.max(0, (totalBufferBytes / Math.max(1, maxBufferBytes)) * 100),
  );
  const bufferRemainingBytes = Math.max(0, maxBufferBytes - totalBufferBytes);
  const bufferRemainingPct = Math.max(0, 100 - bufferUsedPct);

  const freeDiskGb = status?.freeDiskGb ?? sysInfo?.disk_free_gb ?? null;
  const totalDiskGb = sysInfo?.disk_total_gb ?? null;
  const diskUsedPct =
    freeDiskGb != null && totalDiskGb != null && totalDiskGb > 0
      ? Math.min(100, Math.max(0, ((totalDiskGb - freeDiskGb) / totalDiskGb) * 100))
      : 0;
  const diskRemainingPct =
    freeDiskGb != null && totalDiskGb != null && totalDiskGb > 0
      ? Math.max(0, 100 - diskUsedPct)
      : null;

  const isRecording = status?.state === "recording";
  const isLowDisk = freeDiskGb != null && freeDiskGb < 12;

  const signalColor =
    signal.bars >= 3
      ? "bg-emerald-400"
      : signal.bars === 2
        ? "bg-amber-400"
        : signal.bars === 1
          ? "bg-red-400"
          : "bg-zinc-600";

  const downlinkText = getBrowserDownlink();

  return (
    <div className="pt-themed-app flex min-h-screen w-full flex-col bg-[#080809] text-white">
      {/* Slim draggable titlebar with Lock button */}
      <header
        className="sticky top-0 z-40 flex h-9 w-full shrink-0 select-none items-center justify-between border-b border-white/[0.08] bg-[#080809]/95 px-4 backdrop-blur-md"
        style={{ WebkitAppRegion: "drag" } as CSSProperties}
      >
        <div className="flex items-center gap-2 pl-[68px]">
          <span
            className={`inline-block size-1.5 rounded-full ${
              isRecording ? "bg-red-500 animate-pulse" : "bg-[#FF6A00]"
            }`}
          />
          <span className="font-mono text-[11px] font-medium tracking-wider text-zinc-400">
            PlayTrace • Staff Status
          </span>
        </div>

        <div
          className="flex items-center gap-2.5"
          style={{ WebkitAppRegion: "no-drag" } as CSSProperties}
        >
          <span className="font-mono text-[10.5px] text-zinc-500">
            {profile.cyber_cafe_name}
          </span>
          <button
            type="button"
            onClick={onLockApp}
            className="inline-flex h-6 items-center gap-1 rounded-full border border-white/10 bg-[#141419] px-2.5 font-mono text-[10px] font-medium text-zinc-300 transition hover:border-[#FF6A00]/60 hover:text-white cursor-pointer"
          >
            <LockKeyhole className="size-3 text-[#FF6A00]" />
            <span>Lock</span>
          </button>
        </div>
      </header>

      <main className="mx-auto w-full max-w-4xl flex-1 space-y-6 p-6 sm:p-8">
        {/* Page Heading */}
        <div className="flex flex-col justify-between gap-3 border-b border-white/[0.08] pb-5 sm:flex-row sm:items-end">
          <div>
            <div className="flex items-center gap-2">
              <span
                className={`inline-block size-2 rounded-full ${
                  isRecording
                    ? "bg-red-500 animate-pulse"
                    : status?.watcherActive
                      ? "bg-emerald-400"
                      : "bg-zinc-500"
                }`}
              />
              <span className="font-mono text-[11px] uppercase tracking-[0.2em] text-zinc-400">
                {isRecording
                  ? `Recording ${status?.activeGame?.name || "session"}`
                  : status?.watcherActive
                    ? "Watcher Armed • Read-Only Staff View"
                    : "Read-Only Staff View"}
              </span>
            </div>
            <h1 className="mt-2 text-2xl font-semibold tracking-tight text-white">
              Queue, Signal &amp; Storage
            </h1>
          </div>

          <button
            type="button"
            onClick={loadAll}
            disabled={refreshing}
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-white/15 bg-[#141418] px-3.5 text-xs text-zinc-300 transition hover:border-white/30 hover:text-white cursor-pointer"
          >
            <RefreshCw
              className={`size-3.5 ${refreshing ? "animate-spin text-[#FF6A00]" : ""}`}
            />
            <span>Refresh</span>
          </button>
        </div>

        {/* Row 1: Signal Strength + Storage Bars Remaining */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {/* Signal Strength */}
          <div className="rounded-2xl border border-white/[0.08] bg-[#0d0d11] p-5">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[11px] uppercase tracking-wider text-zinc-400">
                Signal Strength
              </span>
              {signal.online ? (
                <Wifi className="size-4 text-[#FF6A00]" />
              ) : (
                <WifiOff className="size-4 text-red-400" />
              )}
            </div>

            <div className="mt-4 flex items-end justify-between gap-4">
              <div>
                <p className="text-2xl font-semibold text-white">
                  {signal.label}
                </p>
                <p className="mt-1 font-mono text-xs text-zinc-400">
                  {signal.online && signal.rttMs != null
                    ? `Ping ${signal.rttMs} ms`
                    : "No internet response"}
                  {downlinkText ? ` • ${downlinkText}` : ""}
                </p>
              </div>

              {/* 4-Bar Signal Indicator */}
              <div
                className="flex items-end gap-1.5 pb-1"
                aria-label={`Signal ${signal.bars} of 4 bars`}
              >
                {[1, 2, 3, 4].map((bar) => (
                  <span
                    key={bar}
                    className={`w-2 rounded-sm transition-colors ${
                      bar <= signal.bars ? signalColor : "bg-white/10"
                    }`}
                    style={{ height: `${8 + bar * 6}px` }}
                  />
                ))}
              </div>
            </div>

            <div className="mt-4 border-t border-white/[0.06] pt-3 font-mono text-[11px] text-zinc-400">
              Upload State:{" "}
              <span className="text-zinc-200">
                {status?.upload?.status === "paused_gaming"
                  ? "Paused while game focused"
                  : signal.online
                    ? "Ready for sync"
                    : "Waiting for connection"}
              </span>
            </div>
          </div>

          {/* Storage & Buffer Bar Remaining */}
          <div className="rounded-2xl border border-white/[0.08] bg-[#0d0d11] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[11px] uppercase tracking-wider text-zinc-400">
                Storage &amp; Buffer Remaining
              </span>
              <HardDrive className="size-4 text-[#FF6A00]" />
            </div>

            {/* Buffer Bar */}
            <div>
              <div className="mb-1.5 flex items-center justify-between text-xs">
                <span className="text-zinc-300">Local Buffer Remaining</span>
                <span className="font-mono font-semibold text-white">
                  {formatBytes(bufferRemainingBytes)} left{" "}
                  <span className="text-zinc-400">
                    ({bufferRemainingPct.toFixed(0)}%)
                  </span>
                </span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-white/10">
                <div
                  className={`h-full rounded-full transition-all ${
                    bufferUsedPct > 85 ? "bg-amber-400" : "bg-[#FF6A00]"
                  }`}
                  style={{ width: `${Math.max(4, bufferUsedPct)}%` }}
                />
              </div>
              <p className="mt-1 font-mono text-[10.5px] text-zinc-500">
                Used {formatBytes(totalBufferBytes)} of {maxBufferGb} GB cap
              </p>
            </div>

            {/* Drive Disk Bar */}
            <div>
              <div className="mb-1.5 flex items-center justify-between text-xs">
                <span className="text-zinc-300">PC Drive Free Space</span>
                <span
                  className={`font-mono font-semibold ${
                    isLowDisk ? "text-amber-300" : "text-white"
                  }`}
                >
                  {freeDiskGb != null ? `${freeDiskGb} GB free` : "--"}
                  {diskRemainingPct != null
                    ? ` (${diskRemainingPct.toFixed(0)}%)`
                    : ""}
                </span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-white/10">
                <div
                  className={`h-full rounded-full transition-all ${
                    isLowDisk ? "bg-red-500" : "bg-emerald-400"
                  }`}
                  style={{
                    width: `${
                      diskRemainingPct != null ? Math.max(4, diskRemainingPct) : 50
                    }%`,
                  }}
                />
              </div>
              <p className="mt-1 font-mono text-[10.5px] text-zinc-500">
                {totalDiskGb != null
                  ? `${totalDiskGb} GB total • 10 GB safety reserve required`
                  : "10 GB minimum free disk safety reserve"}
              </p>
            </div>
          </div>
        </div>

        {/* Queued Chunks List */}
        <section className="rounded-2xl border border-white/[0.08] bg-[#0d0d11] p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <UploadCloud className="size-4 text-[#FF6A00]" />
              <h2 className="text-sm font-semibold text-white">
                Queued for Upload ({queuedItems.length})
              </h2>
            </div>
            <div className="flex items-center gap-3 font-mono text-[11px] text-zinc-400">
              <span>
                Queued Size:{" "}
                <strong className="text-white">
                  {formatBytes(status?.pendingUploadBytes ?? 0)}
                </strong>
              </span>
              <span className="inline-flex items-center gap-1 text-emerald-300">
                <CheckCircle2 className="size-3.5" />
                {uploadedCount} uploaded
              </span>
            </div>
          </div>

          {queuedItems.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-white/10 bg-[#09090d] py-10 text-center">
              <Clock className="size-5 text-zinc-500" />
              <p className="mt-2.5 text-xs font-medium text-zinc-300">
                Queue is empty
              </p>
              <p className="mt-1 text-[11px] text-zinc-500">
                Recorded gameplay chunks waiting for upload will appear here.
              </p>
            </div>
          ) : (
            <div className="max-h-[340px] overflow-y-auto rounded-xl border border-white/[0.06] bg-[#09090d]">
              {queuedItems.map((clip) => {
                const iconSrc =
                  (clip.gameId && appIconMap[clip.gameId]) ||
                  appIconMap[clip.gameName.toLowerCase()] ||
                  null;
                return (
                  <div
                    key={clip.id}
                    className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] px-4 py-3 text-xs last:border-b-0"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <AppLogo
                        name={clip.gameName}
                        src={iconSrc}
                        className="size-8 rounded-lg"
                      />
                      <div className="min-w-0">
                        <p className="truncate font-medium text-white">
                          {clip.gameName}
                        </p>
                        <p className="truncate font-mono text-[10.5px] text-zinc-500">
                          {clip.fileName}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 font-mono text-[11px] text-zinc-400">
                      <span>{formatDuration(clip.durationSec)}</span>
                      <span>{formatBytes(clip.sizeBytes)}</span>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] uppercase ${
                          clip.status === "recording"
                            ? "border-red-500/35 bg-red-500/15 text-red-300"
                            : "border-amber-500/30 bg-amber-500/10 text-amber-200"
                        }`}
                      >
                        {clip.status === "recording" ? "Recording" : "Queued"}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
