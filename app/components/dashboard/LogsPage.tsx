import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  FolderOpen,
  RefreshCw,
  Search,
  Terminal,
  Trash2,
} from "lucide-react";
import type { LogEntry } from "@/vite-env";

type LevelFilter = "all" | "error" | "warn" | "info" | "success";

interface LogsPageProps {
  onBack?: () => void;
}

function formatTime(iso: string) {
  try {
    return new Date(iso).toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
  } catch {
    return iso;
  }
}

export function LogsPage({ onBack }: LogsPageProps) {
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [clearing, setClearing] = useState(false);
  const [levelFilter, setLevelFilter] = useState<LevelFilter>("all");
  const [selectedTag, setSelectedTag] = useState<string>("ALL");
  const [query, setQuery] = useState("");
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const loadLogs = async () => {
    setLoading(true);
    try {
      const res = await window.electronAPI?.listLogs?.({ limit: 500 });
      const rows = Array.isArray(res) ? res : res?.items;
      if (Array.isArray(rows)) {
        setLogs([...rows].reverse());
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadLogs();
    const unsub = window.electronAPI?.onLogEntry?.((entry) => {
      setLogs((prev) => [entry, ...prev].slice(0, 500));
    });
    return () => {
      unsub?.();
    };
  }, []);

  const availableTags = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of logs) {
      if (!map.has(item.tag)) {
        map.set(item.tag, item.tagColor || "#94A3B8");
      }
    }
    return Array.from(map.entries()).map(([tag, color]) => ({ tag, color }));
  }, [logs]);

  const errorCount = useMemo(
    () => logs.filter((l) => l.level === "error" || l.error_logs !== null).length,
    [logs],
  );

  const filteredLogs = useMemo(() => {
    const q = query.trim().toLowerCase();
    return logs.filter((item) => {
      if (levelFilter === "error" && item.level !== "error" && !item.error_logs) {
        return false;
      }
      if (
        levelFilter !== "all" &&
        levelFilter !== "error" &&
        item.level !== levelFilter
      ) {
        return false;
      }
      if (selectedTag !== "ALL" && item.tag !== selectedTag) {
        return false;
      }
      if (q) {
        const hay =
          `${item.tag} ${item.message} ${JSON.stringify(item.meta || "")} ${JSON.stringify(item.error_logs || "")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [logs, levelFilter, selectedTag, query]);

  const handleClearLogs = async () => {
    if (clearing) return;
    setClearing(true);
    try {
      await window.electronAPI?.clearLogs?.();
      setLogs([]);
      setExpandedId(null);
    } finally {
      setClearing(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[color:var(--pt-border)] pb-5">
        <div>
          {onBack ? (
            <button
              type="button"
              onClick={onBack}
              className="mb-3 inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[color:var(--pt-border)] bg-[var(--pt-surface)] px-3.5 py-1.5 text-xs font-medium text-[color:var(--pt-text-medium)] transition hover:text-[color:var(--pt-text)]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Settings
            </button>
          ) : null}

          <div className="flex items-center gap-2 text-xs uppercase tracking-widest text-[color:var(--pt-text-muted)]">
            <Terminal className="h-3.5 w-3.5 text-[#FF6A00]" />
            <span>Runtime &amp; Error Diagnostics</span>
          </div>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-white">
            System Logs
          </h1>
          <p className="mt-1 text-xs text-zinc-400">
            Color-coded runtime activity and prioritized error traces captured
            by PlayTrace.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadLogs()}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-white/10 bg-[#141414] px-3 py-2 text-xs font-medium text-neutral-200 transition hover:bg-white/10"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>

          <button
            type="button"
            onClick={() => void window.electronAPI?.openLogsFolder?.()}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-white/10 bg-[#141414] px-3 py-2 text-xs font-medium text-neutral-200 transition hover:bg-white/10"
          >
            <FolderOpen className="h-3.5 w-3.5 text-neutral-400" />
            Open Folder
          </button>

          <button
            type="button"
            onClick={() => void handleClearLogs()}
            disabled={clearing || logs.length === 0}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs font-medium text-red-300 transition hover:bg-red-500/20 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Trash2 className="h-3.5 w-3.5" />
            {clearing ? "Clearing..." : "Clear Logs"}
          </button>
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="rounded-2xl border border-white/[0.08] bg-[#121212] px-4 py-3">
          <div className="text-[11px] uppercase tracking-wider text-neutral-500">
            Total Buffered
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-xl font-semibold text-white">{logs.length}</span>
            <span className="text-xs text-neutral-500">local entries</span>
          </div>
        </div>

        <div className="rounded-2xl border border-red-500/20 bg-[#141010] px-4 py-3">
          <div className="text-[11px] uppercase tracking-wider text-red-400/80">
            Priority Errors
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-xl font-semibold text-red-400">{errorCount}</span>
            <span className="text-xs text-neutral-500">high-priority alerts</span>
          </div>
        </div>
      </div>

      {/* Filters & Search */}
      <div className="space-y-3 rounded-2xl border border-white/[0.08] bg-[#121212] p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: "all", label: `All (${logs.length})` },
                { id: "error", label: `Errors Only (${errorCount})` },
                { id: "warn", label: "Warnings" },
                { id: "success", label: "Success" },
                { id: "info", label: "Info" },
              ] as { id: LevelFilter; label: string }[]
            ).map((tab) => {
              const active = levelFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setLevelFilter(tab.id)}
                  className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                    active
                      ? tab.id === "error"
                        ? "bg-red-500/20 text-red-300 ring-1 ring-red-500/40"
                        : "bg-[#FF6A00]/20 text-[#FF8533] ring-1 ring-[#FF6A00]/40"
                      : "bg-white/[0.04] text-neutral-400 hover:bg-white/[0.08] hover:text-neutral-200"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="relative min-w-[220px] flex-1 sm:max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-neutral-500" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search tag, message, error..."
              className="w-full rounded-xl border border-white/10 bg-[#0A0A0A] py-1.5 pl-8 pr-3 text-xs text-white placeholder:text-neutral-600 focus:border-[#FF6A00]/50 focus:outline-none"
            />
          </div>
        </div>

        {/* Colored Tag Chips */}
        {availableTags.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 border-t border-white/[0.06] pt-3">
            <button
              type="button"
              onClick={() => setSelectedTag("ALL")}
              className={`cursor-pointer rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition ${
                selectedTag === "ALL"
                  ? "border-white/30 bg-white/15 text-white"
                  : "border-white/10 bg-transparent text-neutral-400 hover:text-white"
              }`}
            >
              All Tags
            </button>
            {availableTags.map(({ tag, color }) => {
              const active = selectedTag === tag;
              return (
                <button
                  key={tag}
                  type="button"
                  onClick={() => setSelectedTag(active ? "ALL" : tag)}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tracking-wide transition"
                  style={{
                    borderColor: active ? color : `${color}45`,
                    backgroundColor: active ? `${color}28` : `${color}12`,
                    color: color,
                  }}
                >
                  <span
                    className="h-1.5 w-1.5 rounded-full"
                    style={{ backgroundColor: color }}
                  />
                  {tag}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Log Stream List */}
      <div className="overflow-hidden rounded-2xl border border-white/[0.08] bg-[#0D0D0D]">
        {filteredLogs.length === 0 ? (
          <div className="px-6 py-14 text-center text-xs text-neutral-500">
            {loading ? "Loading logs..." : "No matching logs found."}
          </div>
        ) : (
          <div className="divide-y divide-white/[0.06]">
            {filteredLogs.map((entry) => {
              const isError = entry.level === "error" || entry.error_logs !== null;
              const isExpanded = expandedId === entry.id;
              const hasDetails =
                Boolean(entry.error_logs) ||
                (entry.meta && Object.keys(entry.meta).length > 0);
              const tagColor = entry.tagColor || "#94A3B8";

              return (
                <div
                  key={entry.id}
                  className={`px-4 py-3 transition ${
                    isError ? "bg-red-950/15 hover:bg-red-950/25" : "hover:bg-white/[0.02]"
                  }`}
                >
                  <div
                    onClick={() =>
                      hasDetails && setExpandedId(isExpanded ? null : entry.id)
                    }
                    className={`flex items-start gap-3 ${
                      hasDetails ? "cursor-pointer" : ""
                    }`}
                  >
                    <span className="mt-0.5 shrink-0 font-mono text-[11px] text-neutral-500">
                      {formatTime(entry.createdAt)}
                    </span>

                    {/* Colored Tag Pill */}
                    <span
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-md border px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider"
                      style={{
                        borderColor: `${tagColor}50`,
                        backgroundColor: `${tagColor}18`,
                        color: tagColor,
                      }}
                    >
                      <span
                        className="h-1.5 w-1.5 rounded-full"
                        style={{ backgroundColor: tagColor }}
                      />
                      {entry.tag}
                    </span>

                    {/* Priority / Error Pill */}
                    {isError && (
                      <span className="shrink-0 rounded-md border border-red-500/40 bg-red-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-red-300">
                        P{entry.priority} ERROR
                      </span>
                    )}

                    <div className="min-w-0 flex-1 text-xs leading-relaxed text-neutral-200">
                      {entry.message}
                    </div>

                    {hasDetails && (
                      <span className="mt-0.5 shrink-0 text-neutral-500">
                        {isExpanded ? (
                          <ChevronDown className="h-4 w-4" />
                        ) : (
                          <ChevronRight className="h-4 w-4" />
                        )}
                      </span>
                    )}
                  </div>

                  {isExpanded && hasDetails && (
                    <div className="mt-3 space-y-2 rounded-xl border border-white/[0.06] bg-black/50 p-3 font-mono text-[11px]">
                      {entry.error_logs && (
                        <div>
                          <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-red-400">
                            Error Details
                          </div>
                          <pre className="overflow-x-auto whitespace-pre-wrap text-red-200/90">
                            {JSON.stringify(entry.error_logs, null, 2)}
                          </pre>
                        </div>
                      )}
                      {entry.meta && Object.keys(entry.meta).length > 0 && (
                        <div>
                          <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-neutral-400">
                            Metadata
                          </div>
                          <pre className="overflow-x-auto whitespace-pre-wrap text-neutral-300">
                            {JSON.stringify(entry.meta, null, 2)}
                          </pre>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
