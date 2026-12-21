import { useEffect, useState } from "react";
import {
  Cpu,
  FolderOpen,
  Gamepad2,
  HardDrive,
  MemoryStick,
  Monitor,
  SlidersHorizontal,
} from "lucide-react";
import { collectSystemInfo, type SystemInfoPayload } from "@/lib/systemInfo";
import type { ProfileRecord } from "@/components/supabase/profiles";

interface HomePageProps {
  profile: ProfileRecord;
  onManageGames: () => void;
}

export function HomePage({ profile, onManageGames }: HomePageProps) {
  const [sysInfo, setSysInfo] = useState<SystemInfoPayload | null>(
    profile.system_info ?? null,
  );
  const [bufferDir, setBufferDir] = useState<string>("Initializing...");
  const [pendingCount, setPendingCount] = useState<number>(0);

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
    };

    refresh();
    const id = window.setInterval(refresh, 4000);
    return () => {
      active = false;
      window.clearInterval(id);
    };
  }, []);

  const selectedApps = profile.selected_apps ?? [];
  const ramUsedGb =
    sysInfo && sysInfo.ram_total_gb > 0
      ? Math.max(0, Number((sysInfo.ram_total_gb - sysInfo.ram_free_gb).toFixed(1)))
      : 0;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 border-b border-white/[0.08] pb-5 sm:flex-row sm:items-end">
        <div>
          <div className="flex items-center gap-2">
            <span className="inline-block size-2 rounded-full bg-emerald-400" />
            <span className="font-mono text-[11px] uppercase tracking-[0.2em] text-zinc-400">
              Station Online • Ready to Capture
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

        <button
          type="button"
          onClick={onManageGames}
          className="inline-flex h-9 items-center gap-2 rounded-full border border-white/15 bg-[#141418] px-4 text-xs font-medium text-white transition hover:border-[#FF6A00] hover:bg-[#FF6A00]/10 cursor-pointer"
        >
          <SlidersHorizontal className="size-3.5 text-[#FF6A00]" />
          <span>Manage Games ({selectedApps.length})</span>
        </button>
      </div>

      {/* System Metrics Grid */}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard
          icon={<Cpu className="size-4 text-[#FF6A00]" />}
          label="Processor"
          value={sysInfo ? `${sysInfo.cpu_cores} Cores` : "--"}
          sub={sysInfo?.cpu_model || "Detecting..."}
        />
        <MetricCard
          icon={<MemoryStick className="size-4 text-white" />}
          label="Memory (RAM)"
          value={
            sysInfo
              ? `${ramUsedGb} / ${sysInfo.ram_total_gb} GB`
              : "--"
          }
          sub={
            sysInfo ? `${sysInfo.ram_free_gb} GB free` : "Detecting..."
          }
        />
        <MetricCard
          icon={<HardDrive className="size-4 text-white" />}
          label="Drive Storage"
          value={
            sysInfo?.disk_free_gb != null
              ? `${sysInfo.disk_free_gb} GB Free`
              : "Managed by OS"
          }
          sub={
            sysInfo?.disk_total_gb != null
              ? `of ${sysInfo.disk_total_gb} GB total`
              : undefined
          }
        />
        <MetricCard
          icon={<Monitor className="size-4 text-[#FF6A00]" />}
          label="Platform"
          value={
            sysInfo ? `${sysInfo.os_type} (${sysInfo.arch})` : "--"
          }
          sub={sysInfo ? `Release ${sysInfo.os_release}` : undefined}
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
            Auto-capture enabled when foreground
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
          <span className="shrink-0 rounded-full border border-white/10 bg-[#141419] px-3 py-1 font-mono text-[11px] text-zinc-300">
            {pendingCount} pending chunks
          </span>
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
