import { useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Check,
  Cpu,
  FolderOpen,
  Gamepad2,
  HardDrive,
  Loader2,
  MemoryStick,
  Monitor,
  Play,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  Square,
  UploadCloud,
} from "lucide-react";
import { collectSystemInfo, type SystemInfoPayload } from "@/lib/systemInfo";
import type { ProfileRecord } from "@/components/supabase/profiles";
import type { RecorderStatus } from "@/vite-env";

interface HomePageProps {
  profile: ProfileRecord;
  onManageGames: () => void;
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "0 MB";
  const mb = bytes / (1024 * 1024);
  if (mb < 1024) return `${mb.toFixed(1)} MB`;
  return `${(mb / 1024).toFixed(2)} GB`;
}

export function HomePage({ profile, onManageGames }: HomePageProps) {
  const [sysInfo, setSysInfo] = useState<SystemInfoPayload | null>(
    profile.system_info ?? null,
  );
  const [bufferDir, setBufferDir] = useState<string>("Initializing...");
  const [pendingCount, setPendingCount] = useState<number>(0);
  const [status, setStatus] = useState<RecorderStatus | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [uiMessage, setUiMessage] = useState<string | null>(null);
  const [consentChecked, setConsentChecked] = useState(false);
  const [ageChecked, setAgeChecked] = useState(false);

  useEffect(() => {
    let active = true;

    const refresh = async () => {
      try {
        const info = await collectSystemInfo();
        if (active) setSysInfo(info);
      } catch {
        // ignore
      }
      if (window.electronAPI?.listRecordings) {
        try {
          const res = await window.electronAPI.listRecordings();
          if (active) {
            setBufferDir(res.bufferDir);
            setPendingCount(
              res.items.filter((i) => i.status === "pending_upload").length,
            );
          }
        } catch {
          // ignore
        }
      }
      if (window.electronAPI?.getRecorderStatus) {
        try {
          const next = await window.electronAPI.getRecorderStatus();
          if (active) setStatus(next);
        } catch {
          // ignore
        }
      }
    };

    refresh();
    const unsub = window.electronAPI?.onRecorderStatus?.((next) => {
      if (active) setStatus(next);
    });
    const id = window.setInterval(refresh, 4000);
    return () => {
      active = false;
      window.clearInterval(id);
      unsub?.();
    };
  }, []);

  const handleAcceptConsent = async () => {
    if (!window.electronAPI?.acceptConsent || !consentChecked || !ageChecked) {
      return;
    }
    setActionBusy(true);
    setUiMessage(null);
    try {
      await window.electronAPI.acceptConsent({
        isAdultOrParentalVerified: ageChecked,
      });
      const next = await window.electronAPI.getRecorderStatus();
      setStatus(next);
    } finally {
      setActionBusy(false);
    }
  };

  const handleRevokeConsent = async () => {
    if (!window.electronAPI?.revokeConsent) return;
    setActionBusy(true);
    setUiMessage(null);
    try {
      await window.electronAPI.revokeConsent();
      setConsentChecked(false);
      setAgeChecked(false);
      const next = await window.electronAPI.getRecorderStatus();
      setStatus(next);
    } finally {
      setActionBusy(false);
    }
  };

  const handleProbeEncoder = async () => {
    if (!window.electronAPI?.probeEncoder) return;
    setActionBusy(true);
    setUiMessage(null);
    try {
      const res = await window.electronAPI.probeEncoder(true);
      if (res.ok && res.encoder) {
        setUiMessage(`Encoder probe passed: ${res.encoder}`);
      } else {
        setUiMessage(res.error || "Encoder probe failed.");
      }
      const next = await window.electronAPI.getRecorderStatus();
      setStatus(next);
    } finally {
      setActionBusy(false);
    }
  };

  const handleTestRecordToggle = async () => {
    if (!window.electronAPI) return;
    setActionBusy(true);
    setUiMessage(null);
    try {
      if (status?.state === "recording") {
        await window.electronAPI.stopRecording();
      } else {
        const res = await window.electronAPI.startTestRecording();
        if (!res.ok) {
          setUiMessage(res.error || "Could not start test recording.");
        }
      }
      const next = await window.electronAPI.getRecorderStatus();
      setStatus(next);
    } finally {
      setActionBusy(false);
    }
  };

  const selectedApps = profile.selected_apps ?? [];
  const ramUsedGb =
    sysInfo && sysInfo.ram_total_gb > 0
      ? Math.max(
          0,
          Number((sysInfo.ram_total_gb - sysInfo.ram_free_gb).toFixed(1)),
        )
      : 0;

  const isRecording = status?.state === "recording";
  const isProbing = status?.state === "probing";
  const consentAccepted = Boolean(status?.consent?.accepted);

  const statusBadgeText = isRecording
    ? `Recording ${status?.activeGame?.name || "session"}`
    : isProbing
      ? "Probing GPU encoder..."
      : status?.state === "stopping"
        ? "Finalizing chunk..."
        : status?.state === "error"
          ? "Recorder Error"
          : consentAccepted
            ? "Armed • Watching Games"
            : "Idle • Awaiting Player Consent";

  const statusDotClass = isRecording
    ? "bg-red-500 animate-pulse"
    : status?.state === "error"
      ? "bg-amber-400"
      : consentAccepted
        ? "bg-emerald-400"
        : "bg-zinc-500";

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 border-b border-white/[0.08] pb-5 sm:flex-row sm:items-end">
        <div>
          <div className="flex items-center gap-2">
            <span className={`inline-block size-2 rounded-full ${statusDotClass}`} />
            <span className="font-mono text-[11px] uppercase tracking-[0.2em] text-zinc-400">
              {statusBadgeText}
            </span>
          </div>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight text-white">
            {profile.cyber_cafe_name}
          </h1>
          <p className="mt-1 text-xs text-zinc-400">
            {[
              profile.location?.address,
              profile.location?.city,
              profile.location?.state,
              profile.location?.pincode,
            ]
              .filter(Boolean)
              .join(", ")}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={actionBusy || isRecording}
            onClick={handleProbeEncoder}
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-white/15 bg-[#141418] px-3.5 text-xs font-medium text-zinc-200 transition hover:border-white/30 hover:text-white disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`size-3.5 ${isProbing ? "animate-spin text-[#FF6A00]" : ""}`} />
            <span>Probe</span>
          </button>

          <button
            type="button"
            disabled={actionBusy || (!isRecording && !consentAccepted)}
            onClick={handleTestRecordToggle}
            className={`inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-xs font-semibold transition disabled:opacity-40 cursor-pointer ${
              isRecording
                ? "border border-red-500/40 bg-red-500/15 text-red-200 hover:bg-red-500/25"
                : "bg-[#FF6A00] text-white hover:bg-[#e55f00]"
            }`}
          >
            {actionBusy ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : isRecording ? (
              <Square className="size-3 fill-current" />
            ) : (
              <Play className="size-3 fill-current" />
            )}
            <span>{isRecording ? "Stop Recording" : "Test Record"}</span>
          </button>

          <button
            type="button"
            onClick={onManageGames}
            className="inline-flex h-9 items-center gap-2 rounded-full border border-white/15 bg-[#141418] px-4 text-xs font-medium text-white transition hover:border-[#FF6A00] hover:bg-[#FF6A00]/10 cursor-pointer"
          >
            <SlidersHorizontal className="size-3.5 text-[#FF6A00]" />
            <span>Games ({selectedApps.length})</span>
          </button>
        </div>
      </div>

      {/* Alerts / Errors */}
      {status?.alert || status?.lastError || status?.ffmpegError || uiMessage ? (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 text-xs text-amber-100">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-400" />
          <div className="space-y-0.5 font-mono text-[11px]">
            {status?.alert ? <p>{status.alert}</p> : null}
            {status?.ffmpegError ? <p>{status.ffmpegError}</p> : null}
            {status?.lastError ? <p>{status.lastError}</p> : null}
            {uiMessage ? <p className="text-white">{uiMessage}</p> : null}
          </div>
        </div>
      ) : null}

      {/* Per-Session Player Consent Card */}
      <section className="rounded-2xl border border-white/[0.08] bg-[#0d0d11] p-5">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
          <div className="flex items-start gap-3">
            <div
              className={`mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl border ${
                consentAccepted
                  ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-400"
                  : "border-white/10 bg-[#141419] text-[#FF6A00]"
              }`}
            >
              <ShieldCheck className="size-4" />
            </div>
            <div className="space-y-1">
              <h2 className="text-sm font-semibold text-white">
                Player Session Consent
              </h2>
              {consentAccepted ? (
                <p className="text-xs text-zinc-400">
                  Active for this session (video only, no audio). Consent ID:{" "}
                  <span className="font-mono text-zinc-200">
                    {status?.consent?.consentId?.slice(0, 8)}…
                  </span>
                </p>
              ) : (
                <p className="text-xs text-zinc-400">
                  Each player must agree before recording begins. No agreement,
                  no recording. (DPDP-aligned notice; video only, no audio.)
                </p>
              )}
            </div>
          </div>

          {consentAccepted ? (
            <button
              type="button"
              disabled={actionBusy}
              onClick={handleRevokeConsent}
              className="shrink-0 rounded-full border border-white/15 bg-[#141419] px-3.5 py-1.5 text-xs font-medium text-zinc-200 transition hover:border-red-500/40 hover:text-red-200 cursor-pointer"
            >
              End Session / Revoke
            </button>
          ) : null}
        </div>

        {!consentAccepted ? (
          <div className="mt-4 space-y-2.5 border-t border-white/[0.06] pt-4">
            <label className="flex cursor-pointer items-start gap-2.5 text-xs text-zinc-300 select-none">
              <button
                type="button"
                role="checkbox"
                aria-checked={consentChecked}
                onClick={() => setConsentChecked((v) => !v)}
                className={`mt-0.5 flex size-4 shrink-0 items-center justify-center rounded border transition cursor-pointer ${
                  consentChecked
                    ? "border-[#FF6A00] bg-[#FF6A00] text-white"
                    : "border-white/25 bg-[#161619] text-transparent"
                }`}
              >
                <Check className="size-3" strokeWidth={3} />
              </button>
              <span>
                The current player consents to gameplay window recording for
                this session (auto-stops on focus loss or via tray/Stop button).
              </span>
            </label>

            <label className="flex cursor-pointer items-start gap-2.5 text-xs text-zinc-300 select-none">
              <button
                type="button"
                role="checkbox"
                aria-checked={ageChecked}
                onClick={() => setAgeChecked((v) => !v)}
                className={`mt-0.5 flex size-4 shrink-0 items-center justify-center rounded border transition cursor-pointer ${
                  ageChecked
                    ? "border-[#FF6A00] bg-[#FF6A00] text-white"
                    : "border-white/25 bg-[#161619] text-transparent"
                }`}
              >
                <Check className="size-3" strokeWidth={3} />
              </button>
              <span>
                Player is 18+ (or has verified parental consent if under 18).
              </span>
            </label>

            <div className="pt-1">
              <button
                type="button"
                disabled={actionBusy || !consentChecked || !ageChecked}
                onClick={handleAcceptConsent}
                className="inline-flex h-8 items-center gap-1.5 rounded-full bg-white px-4 text-xs font-semibold text-black transition hover:bg-[#FF6A00] hover:text-white disabled:opacity-35 cursor-pointer"
              >
                <Check className="size-3.5" />
                <span>Agree &amp; Arm Recorder</span>
              </button>
            </div>
          </div>
        ) : null}
      </section>

      {/* Live Recorder & System Telemetry */}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard
          icon={<Activity className="size-4 text-[#FF6A00]" />}
          label="CPU (Sys / Recorder)"
          value={
            status
              ? `${status.systemCpuPct}% / ${status.recorderCpuPct}%`
              : "--"
          }
          sub={
            status?.encodingSpeed != null
              ? `Encode speed ${status.encodingSpeed.toFixed(2)}x`
              : status?.watcherActive
                ? "Win32 watcher active"
                : "Watcher idle"
          }
        />
        <MetricCard
          icon={<Monitor className="size-4 text-white" />}
          label="Encoder"
          value={status?.encoder || "Not probed"}
          sub={
            status?.ffmpegOk
              ? `FFmpeg ${status.ffmpegVersion} • ${status.captureMode}`
              : "Bundled FFmpeg missing"
          }
        />
        <MetricCard
          icon={<UploadCloud className="size-4 text-[#FF6A00]" />}
          label="Pending Upload"
          value={formatBytes(status?.pendingUploadBytes ?? 0)}
          sub={`${pendingCount} chunk(s) • ${status?.upload?.status?.replace("_", " ") || "idle"}`}
        />
        <MetricCard
          icon={<HardDrive className="size-4 text-white" />}
          label="Drive Storage"
          value={
            status?.freeDiskGb != null
              ? `${status.freeDiskGb} GB Free`
              : sysInfo?.disk_free_gb != null
                ? `${sysInfo.disk_free_gb} GB Free`
                : "Managed by OS"
          }
          sub={
            status?.totalBufferBytes
              ? `Buffer: ${formatBytes(status.totalBufferBytes)}`
              : "Min 10 GB free required"
          }
        />
      </div>

      {/* Hardware Metrics */}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
        <MetricCard
          icon={<Cpu className="size-4 text-[#FF6A00]" />}
          label="Processor"
          value={sysInfo ? `${sysInfo.cpu_cores} Cores` : "--"}
          sub={sysInfo?.cpu_model || "Detecting..."}
        />
        <MetricCard
          icon={<MemoryStick className="size-4 text-white" />}
          label="Memory (RAM)"
          value={sysInfo ? `${ramUsedGb} / ${sysInfo.ram_total_gb} GB` : "--"}
          sub={sysInfo ? `${sysInfo.ram_free_gb} GB free` : "Detecting..."}
        />
      </div>

      {/* Whitelisted Games */}
      <section className="rounded-2xl border border-white/[0.08] bg-[#0d0d11] p-5">
        <div className="mb-3.5 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Gamepad2 className="size-4 text-[#FF6A00]" />
            <h2 className="text-sm font-semibold text-white">
              Whitelisted Games ({selectedApps.length})
            </h2>
          </div>
          <span className="font-mono text-[11px] text-zinc-500">
            {status?.activeWindowExe
              ? `Foreground: ${status.activeWindowExe}`
              : "Launchers blocked automatically"}
          </span>
        </div>

        <div className="flex flex-wrap gap-2">
          {selectedApps.map((app) => (
            <div
              key={app.id}
              className="flex items-center gap-2 rounded-xl border border-white/[0.08] bg-[#141419] px-3 py-2"
            >
              <span className="inline-block size-1.5 rounded-full bg-[#FF6A00]" />
              <span className="text-xs font-medium text-white">{app.name}</span>
              <span className="font-mono text-[10px] text-zinc-500">
                {app.executable}
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* Local Temp Buffer Card */}
      <section className="rounded-2xl border border-white/[0.08] bg-[#0d0d11] p-5">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <FolderOpen className="size-4 text-[#FF6A00]" />
              <h2 className="text-sm font-semibold text-white">
                Local Temp Buffer
              </h2>
            </div>
            <p className="mt-2 truncate font-mono text-xs text-zinc-400">
              {bufferDir}
            </p>
          </div>
          <button
            type="button"
            onClick={() => window.electronAPI?.openRecordingsFolder?.(bufferDir)}
            className="shrink-0 rounded-full border border-white/10 bg-[#141419] px-3.5 py-1.5 font-mono text-[11px] text-zinc-200 transition hover:border-[#FF6A00] hover:text-white cursor-pointer"
          >
            Open Folder
          </button>
        </div>
      </section>
    </div>
  );
}

function MetricCard({
  icon,
  label,
  value,
  sub,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  sub?: string;
}) {
  return (
    <div className="rounded-2xl border border-white/[0.08] bg-[#0d0d11] p-4">
      <div className="flex items-center justify-between">
        <span className="font-mono text-[10.5px] uppercase tracking-wider text-zinc-500">
          {label}
        </span>
        {icon}
      </div>
      <p className="mt-2.5 truncate text-lg font-semibold text-white">
        {value}
      </p>
      {sub ? (
        <p className="mt-0.5 truncate font-mono text-[11px] text-zinc-400">
          {sub}
        </p>
      ) : null}
    </div>
  );
}
