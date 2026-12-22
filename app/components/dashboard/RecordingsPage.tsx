import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  Calendar,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Film,
  FolderOpen,
  Play,
  RefreshCw,
  X,
} from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";
import { IconFolder, type FolderIcon } from "@/components/ui/IconFolder";
import { AppLogo, toFolderIcon } from "@/components/ui/AppLogo";
import {
  ViewSwitcherPill,
  type RecordingsViewMode,
} from "@/components/ui/ViewSwitcherPill";
import type { ProfileRecord } from "@/components/supabase/profiles";
import type {
  AppIconTarget,
  DiscoveredApp,
  LocalRecordingItem,
} from "@/vite-env";

interface RecordingsPageProps {
  profile: ProfileRecord;
  themeTone?: "dark" | "light";
}

interface DateFolderGroup {
  dateKey: string;
  title: string;
  subtitle: string;
  games: string[];
  icons: FolderIcon[];
  items: LocalRecordingItem[];
}

function normalizeAppKey(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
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

function formatDateHeading(dateKey: string): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  if (!y || !m || !d) return dateKey;
  const dateObj = new Date(y, m - 1, d);
  const now = new Date();
  const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const yest = new Date(now);
  yest.setDate(now.getDate() - 1);
  const yestKey = `${yest.getFullYear()}-${String(yest.getMonth() + 1).padStart(2, "0")}-${String(yest.getDate()).padStart(2, "0")}`;

  const short = dateObj.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
  if (dateKey === todayKey) return "Today";
  if (dateKey === yestKey) return "Yesterday";
  return short;
}

function buildSamplePreviewItems(
  profile: ProfileRecord,
  discoveredApps: DiscoveredApp[],
): LocalRecordingItem[] {
  const selected =
    profile.selected_apps && profile.selected_apps.length > 0
      ? profile.selected_apps
      : discoveredApps.filter((a) => Boolean(a.icon)).slice(0, 4);

  const fallbackSample = [
    { id: "sample:valorant", name: "Valorant" },
    { id: "sample:cs2", name: "Counter-Strike 2" },
    { id: "sample:minecraft", name: "Minecraft" },
    { id: "sample:gtav", name: "GTA V" },
  ];

  const sourceList = selected.length > 0 ? selected : fallbackSample;

  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);

  const items: LocalRecordingItem[] = [];
  sourceList.slice(0, 4).forEach((app, idx) => {
    const slug = app.name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
    items.push({
      id: `sample:t1:${idx}`,
      fileName: `${today.toISOString().slice(0, 10)}_${slug}_chunk_001.mp4`,
      path: "",
      status: idx % 2 === 0 ? "uploaded" : "pending_upload",
      gameName: app.name,
      gameId: app.id,
      durationSec: 300,
      sizeBytes: 148 * 1024 * 1024 + idx * 18 * 1024 * 1024,
      createdAt: new Date(today.getTime() - idx * 18 * 60 * 1000).toISOString(),
    });
  });

  sourceList.slice(0, 2).forEach((app, idx) => {
    const slug = app.name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
    items.push({
      id: `sample:y1:${idx}`,
      fileName: `${yesterday.toISOString().slice(0, 10)}_${slug}_chunk_001.mp4`,
      path: "",
      status: "uploaded",
      gameName: app.name,
      gameId: app.id,
      durationSec: 300,
      sizeBytes: 164 * 1024 * 1024,
      createdAt: yesterday.toISOString(),
    });
  });

  return items;
}

export function RecordingsPage({ profile, themeTone = "dark" }: RecordingsPageProps) {
  const [realItems, setRealItems] = useState<LocalRecordingItem[]>([]);
  const [discoveredApps, setDiscoveredApps] = useState<DiscoveredApp[]>([]);
  const [resolvedIconMap, setResolvedIconMap] = useState<Map<string, string>>(
    () => new Map(),
  );
  const [bufferDir, setBufferDir] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [previewSample, setPreviewSample] = useState(false);

  const [viewMode, setViewMode] = useState<RecordingsViewMode>("grid");
  const [openDateKey, setOpenDateKey] = useState<string | null>(null);
  const [selectedAppFilter, setSelectedAppFilter] = useState<string | null>(
    null,
  );
  const [selectedClipId, setSelectedClipId] = useState<string | null>(null);
  const [playingClip, setPlayingClip] = useState<LocalRecordingItem | null>(
    null,
  );
  const [videoErrorId, setVideoErrorId] = useState<string | null>(null);

  useEffect(() => {
    if (!playingClip) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setPlayingClip(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [playingClip]);

  const openClipPlayer = useCallback((clip: LocalRecordingItem) => {
    if (!clip.mediaUrl && !clip.path) return;
    setVideoErrorId(null);
    setPlayingClip(clip);
  }, []);

  const openExternal = useCallback((clip: LocalRecordingItem) => {
    if (!clip.path) return;
    window.electronAPI?.openRecordingFile?.(clip.path).catch(() => {});
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [recRes, discovered] = await Promise.all([
        window.electronAPI?.listRecordings
          ? window.electronAPI.listRecordings()
          : Promise.resolve({ bufferDir: "", items: [] }),
        window.electronAPI?.discoverApps
          ? window.electronAPI.discoverApps()
          : Promise.resolve([]),
      ]);

      setRealItems(recRes.items);
      setBufferDir(recRes.bufferDir);
      setDiscoveredApps(discovered);

      // Build unified icon lookup across discovered apps, selected apps, and recorded sessions
      const iconLookup = new Map<string, string>();
      const register = (key: string | undefined, icon: string | null | undefined) => {
        if (!key || !icon) return;
        const lower = key.toLowerCase().trim();
        const norm = normalizeAppKey(key);
        iconLookup.set(key, icon);
        iconLookup.set(lower, icon);
        if (norm) iconLookup.set(norm, icon);
      };

      for (const app of discovered) {
        register(app.id, app.icon);
        register(app.name, app.icon);
        register(app.executable, app.icon);
      }

      if (window.electronAPI?.resolveAppIcons) {
        const targets: AppIconTarget[] = [
          ...(profile.selected_apps ?? []).map((a) => ({
            id: a.id,
            name: a.name,
            path: a.path,
          })),
          ...recRes.items.map((item) => ({
            id: item.gameId,
            name: item.gameName,
          })),
        ];
        if (targets.length > 0) {
          const extraIcons = await window.electronAPI.resolveAppIcons(targets);
          for (const [k, dataUrl] of Object.entries(extraIcons)) {
            register(k, dataUrl);
          }
        }
      }

      setResolvedIconMap(iconLookup);
    } finally {
      setLoading(false);
    }
  }, [profile.selected_apps]);

  useEffect(() => {
    load();
  }, [load]);

  const findIconSrc = useCallback(
    (appName: string, appId?: string): string | null => {
      if (appId) {
        const byId =
          resolvedIconMap.get(appId) ??
          resolvedIconMap.get(appId.toLowerCase());
        if (byId) return byId;
      }
      const lower = appName.toLowerCase().trim();
      const norm = normalizeAppKey(appName);
      return (
        resolvedIconMap.get(lower) ??
        resolvedIconMap.get(norm) ??
        null
      );
    },
    [resolvedIconMap],
  );

  const activeItems = useMemo(() => {
    if (realItems.length > 0) return realItems;
    if (previewSample) return buildSamplePreviewItems(profile, discoveredApps);
    return [];
  }, [realItems, previewSample, profile, discoveredApps]);

  const dateFolders = useMemo<DateFolderGroup[]>(() => {
    const byDate = new Map<string, LocalRecordingItem[]>();

    for (const item of activeItems) {
      const d = new Date(item.createdAt);
      const dateKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      const bucket = byDate.get(dateKey) ?? [];
      bucket.push(item);
      byDate.set(dateKey, bucket);
    }

    return Array.from(byDate.entries())
      .sort(([a], [b]) => b.localeCompare(a))
      .map(([dateKey, items]) => {
        const distinctMap = new Map<string, string | undefined>();
        for (const item of items) {
          const name = item.gameName || "Recorded App";
          if (!distinctMap.has(name)) {
            distinctMap.set(name, item.gameId);
          }
        }
        const distinctNames = Array.from(distinctMap.keys());
        const totalBytes = items.reduce((acc, i) => acc + i.sizeBytes, 0);
        const formattedFullDate = new Date(
          `${dateKey}T00:00:00`,
        ).toLocaleDateString("en-GB", {
          day: "2-digit",
          month: "short",
          year: "numeric",
        });

        const icons: FolderIcon[] = distinctNames.map((appName) => {
          const appId = distinctMap.get(appName);
          return toFolderIcon(appName, findIconSrc(appName, appId));
        });

        return {
          dateKey,
          title: formatDateHeading(dateKey),
          subtitle: `${formattedFullDate} • ${items.length} ${items.length === 1 ? "chunk" : "chunks"} • ${formatBytes(totalBytes)}`,
          games: distinctNames,
          icons,
          items,
        };
      });
  }, [activeItems, findIconSrc]);

  const effectiveDateKey = openDateKey ?? dateFolders[0]?.dateKey ?? null;
  const activeFolder = useMemo(
    () => dateFolders.find((f) => f.dateKey === openDateKey) ?? null,
    [dateFolders, openDateKey],
  );
  const columnFolder = useMemo(
    () => dateFolders.find((f) => f.dateKey === effectiveDateKey) ?? null,
    [dateFolders, effectiveDateKey],
  );

  const visibleChunks = useMemo(() => {
    const source = activeFolder ? activeFolder.items : activeItems;
    if (!selectedAppFilter) return source;
    return source.filter(
      (i) => i.gameName.toLowerCase() === selectedAppFilter.toLowerCase(),
    );
  }, [activeFolder, activeItems, selectedAppFilter]);

  const columnClips = useMemo(() => {
    if (!columnFolder) return [];
    const targetApp = selectedAppFilter ?? columnFolder.games[0] ?? null;
    if (!targetApp) return columnFolder.items;
    return columnFolder.items.filter(
      (i) => i.gameName.toLowerCase() === targetApp.toLowerCase(),
    );
  }, [columnFolder, selectedAppFilter]);

  const galleryClip = useMemo(() => {
    const list = visibleChunks.length > 0 ? visibleChunks : activeItems;
    return list.find((i) => i.id === selectedClipId) ?? list[0] ?? null;
  }, [visibleChunks, activeItems, selectedClipId]);

  const renderStatusBadge = (status: LocalRecordingItem["status"]) => (
    <span
      className={`rounded-full border px-2 py-0.5 font-mono text-[10px] uppercase ${
        status === "uploaded"
          ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-300"
          : "border-amber-500/40 bg-amber-500/10 text-amber-300"
      }`}
    >
      {status.replace("_", " ")}
    </span>
  );

  return (
    <div className="space-y-6">
      {/* Header + Finder Segmented View Switcher Pill */}
      <div className="flex flex-col justify-between gap-4 border-b border-white/[0.08] pb-5 sm:flex-row sm:items-center">
        <div className="min-w-0">
          <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-[#FF6A00]">
            {previewSample && realItems.length === 0
              ? "Sample Preview Mode"
              : "Local Queue & Archive"}
          </p>
          <h1 className="mt-1.5 truncate text-2xl font-semibold tracking-tight text-white">
            {activeFolder && (viewMode === "grid" || viewMode === "list")
              ? `${activeFolder.title} Recordings`
              : "Previous Recordings"}
          </h1>
          {bufferDir && !activeFolder ? (
            <p className="mt-1 flex items-center gap-1.5 font-mono text-[11px] text-zinc-500">
              <FolderOpen className="size-3.5 shrink-0" />
              <span className="truncate">{bufferDir}</span>
            </p>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Segmented Glass View Switcher */}
          <ViewSwitcherPill value={viewMode} onChange={setViewMode} />

          {realItems.length === 0 && previewSample ? (
            <button
              type="button"
              onClick={() => {
                setPreviewSample(false);
                setOpenDateKey(null);
                setSelectedAppFilter(null);
              }}
              className="inline-flex h-9 items-center rounded-full border border-white/15 bg-[#141418] px-3.5 text-xs text-zinc-300 transition hover:border-white/30 hover:text-white cursor-pointer"
            >
              Exit Preview
            </button>
          ) : null}

          <button
            type="button"
            onClick={load}
            disabled={loading}
            aria-label="Refresh recordings"
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-white/15 bg-[#141418] px-3.5 text-xs text-zinc-300 transition hover:border-white/30 hover:text-white cursor-pointer"
          >
            <RefreshCw
              className={`size-3.5 ${loading ? "animate-spin text-[#FF6A00]" : ""}`}
            />
          </button>
        </div>
      </div>

      {/* Main Content */}
      <AnimatePresence mode="wait">
        {loading ? (
          <motion.div
            key="loading"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="flex min-h-[320px] items-center justify-center font-mono text-xs uppercase tracking-widest text-zinc-500"
          >
            Loading recordings...
          </motion.div>
        ) : activeItems.length === 0 ? (
          <motion.div
            key="empty"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="flex min-h-[340px] flex-col items-center justify-center rounded-2xl border border-dashed border-white/12 bg-[#0b0b0f] p-8 text-center"
          >
            <div className="flex size-12 items-center justify-center rounded-2xl border border-white/10 bg-[#141419]">
              <Film className="size-5 text-zinc-400" />
            </div>
            <h2 className="mt-4 text-base font-medium text-white">
              No recordings captured yet
            </h2>
            <p className="mt-1 max-w-md text-xs leading-relaxed text-zinc-400">
              Recorded app and gameplay chunks will appear here with Grid, List,
              Columns, and Gallery views.
            </p>
            <button
              type="button"
              onClick={() => setPreviewSample(true)}
              className="mt-5 rounded-full border border-white/15 bg-white/5 px-4 py-2 text-xs font-medium text-white transition hover:border-[#FF6A00] hover:bg-[#FF6A00]/15 cursor-pointer"
            >
              Preview Folder Layout
            </button>
          </motion.div>
        ) : viewMode === "columns" ? (
          /* MODE 3: Finder 3-Column View (Date -> Apps & Games -> Clips) */
          <motion.div
            key="view-columns"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="grid min-h-[420px] grid-cols-1 overflow-hidden rounded-2xl border border-white/[0.08] bg-[#0c0c10] md:grid-cols-3"
          >
            {/* Column 1: Dates */}
            <div className="border-b border-white/[0.08] p-2.5 md:border-b-0 md:border-r">
              <p className="px-2.5 py-1.5 font-mono text-[10px] uppercase tracking-widest text-zinc-500">
                Date
              </p>
              <div className="mt-1 space-y-1">
                {dateFolders.map((folder) => {
                  const selected = folder.dateKey === columnFolder?.dateKey;
                  return (
                    <button
                      key={folder.dateKey}
                      type="button"
                      onClick={() => {
                        setOpenDateKey(folder.dateKey);
                        setSelectedAppFilter(null);
                      }}
                      className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs transition cursor-pointer ${
                        selected
                          ? "bg-[#FF6A00] font-medium text-white"
                          : "text-zinc-300 hover:bg-white/[0.05]"
                      }`}
                    >
                      <span className="flex items-center gap-2 truncate">
                        <Calendar className="size-3.5 shrink-0" />
                        <span className="truncate">{folder.title}</span>
                      </span>
                      <ChevronRight className="size-3.5 shrink-0 opacity-70" />
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Column 2: Apps & Games played on that Date */}
            <div className="border-b border-white/[0.08] p-2.5 md:border-b-0 md:border-r">
              <p className="px-2.5 py-1.5 font-mono text-[10px] uppercase tracking-widest text-zinc-500">
                Apps & Games
              </p>
              <div className="mt-1 space-y-1">
                {(columnFolder?.games ?? []).map((appName) => {
                  const activeApp =
                    selectedAppFilter ?? columnFolder?.games[0];
                  const selected =
                    activeApp?.toLowerCase() === appName.toLowerCase();
                  return (
                    <button
                      key={appName}
                      type="button"
                      onClick={() => setSelectedAppFilter(appName)}
                      className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs transition cursor-pointer ${
                        selected
                          ? "bg-[var(--pt-accent-soft)] font-medium text-[color:var(--pt-text)] ring-1 ring-[color:var(--pt-accent)]/40"
                          : "text-[color:var(--pt-text-muted)] hover:bg-[var(--pt-surface-active)] hover:text-[color:var(--pt-text)]"
                      }`}
                    >
                      <span className="flex items-center gap-2 truncate">
                        <AppLogo
                          name={appName}
                          src={findIconSrc(appName)}
                          className="size-5 rounded-md"
                        />
                        <span className="truncate">{appName}</span>
                      </span>
                      <ChevronRight className="size-3.5 shrink-0 opacity-60" />
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Column 3: Clips */}
            <div className="p-2.5">
              <p className="px-2.5 py-1.5 font-mono text-[10px] uppercase tracking-widest text-zinc-500">
                Clips ({columnClips.length}) • Double-click to play
              </p>
              <div className="mt-1 space-y-1.5">
                {columnClips.map((clip) => (
                  <div
                    key={clip.id}
                    onDoubleClick={() => openClipPlayer(clip)}
                    title={
                      clip.mediaUrl
                        ? "Double-click to play video"
                        : "Sample preview item"
                    }
                    className={`group rounded-xl border border-white/[0.06] bg-[#131318] p-2.5 transition ${
                      clip.mediaUrl
                        ? "cursor-pointer hover:border-[#FF6A00]/45 hover:bg-[#17171e]"
                        : ""
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate font-mono text-[11.5px] text-white">
                        {clip.fileName}
                      </p>
                      {clip.mediaUrl ? (
                        <Play className="size-3 shrink-0 text-[#FF6A00] opacity-70 transition group-hover:opacity-100" />
                      ) : null}
                    </div>
                    <div className="mt-1.5 flex items-center justify-between">
                      <span className="font-mono text-[10.5px] text-zinc-400">
                        {formatDuration(clip.durationSec)} •{" "}
                        {formatBytes(clip.sizeBytes)}
                      </span>
                      {renderStatusBadge(clip.status)}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </motion.div>
        ) : viewMode === "gallery" ? (
          /* MODE 4: Gallery Stage (Real Playable Video) + Bottom Thumbnail Strip */
          <motion.div
            key="view-gallery"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="space-y-4"
          >
            {galleryClip ? (
              galleryClip.mediaUrl ? (
                <div className="overflow-hidden rounded-2xl border border-white/[0.08] bg-[#0c0c10]">
                  <div className="relative flex aspect-video max-h-[480px] w-full items-center justify-center bg-black">
                    {videoErrorId === galleryClip.id ? (
                      <div className="flex flex-col items-center gap-3 p-6 text-center">
                        <Film className="size-8 text-zinc-500" />
                        <p className="text-xs text-zinc-300">
                          Could not play this clip inline.
                        </p>
                        <button
                          type="button"
                          onClick={() => openExternal(galleryClip)}
                          className="inline-flex items-center gap-1.5 rounded-full bg-[#FF6A00] px-4 py-1.5 text-xs font-semibold text-white transition hover:bg-[#e55f00] cursor-pointer"
                        >
                          <ExternalLink className="size-3.5" />
                          <span>Open in External Player</span>
                        </button>
                      </div>
                    ) : (
                      <video
                        key={galleryClip.id}
                        src={galleryClip.mediaUrl}
                        controls
                        playsInline
                        preload="metadata"
                        onError={() => setVideoErrorId(galleryClip.id)}
                        className="h-full w-full bg-black object-contain"
                      />
                    )}
                  </div>

                  {/* Metadata Footer */}
                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.08] px-4 py-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <AppLogo
                        name={galleryClip.gameName}
                        src={findIconSrc(
                          galleryClip.gameName,
                          galleryClip.gameId,
                        )}
                        className="size-10 shrink-0 rounded-xl"
                      />
                      <div className="min-w-0">
                        <h2 className="truncate text-sm font-semibold text-white">
                          {galleryClip.gameName}
                        </h2>
                        <p className="truncate font-mono text-[11px] text-zinc-400">
                          {galleryClip.fileName}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {galleryClip.resolution && galleryClip.fps ? (
                        <span className="rounded-md border border-white/10 bg-white/[0.05] px-2 py-0.5 font-mono text-[10px] text-zinc-300">
                          {galleryClip.resolution} {galleryClip.fps}fps
                        </span>
                      ) : null}
                      {galleryClip.encoderUsed ? (
                        <span className="rounded-md border border-white/10 bg-white/[0.05] px-2 py-0.5 font-mono text-[10px] text-zinc-300">
                          {galleryClip.encoderUsed}
                        </span>
                      ) : null}
                      <span className="font-mono text-[11px] text-zinc-400">
                        {formatDuration(galleryClip.durationSec)} •{" "}
                        {formatBytes(galleryClip.sizeBytes)}
                      </span>
                      {renderStatusBadge(galleryClip.status)}
                      {galleryClip.path ? (
                        <button
                          type="button"
                          onClick={() => openExternal(galleryClip)}
                          title="Open in default media player"
                          className="inline-flex h-7 items-center gap-1 rounded-full border border-white/15 bg-[#141419] px-2.5 text-[10.5px] font-medium text-zinc-200 transition hover:border-[#FF6A00] hover:text-white cursor-pointer"
                        >
                          <ExternalLink className="size-3" />
                          <span>External</span>
                        </button>
                      ) : null}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center rounded-2xl border border-white/[0.08] bg-[#0c0c10] p-8 text-center">
                  <AppLogo
                    name={galleryClip.gameName}
                    src={findIconSrc(galleryClip.gameName, galleryClip.gameId)}
                    className="size-24 rounded-3xl shadow-2xl"
                  />
                  <h2 className="mt-4 text-lg font-semibold text-white">
                    {galleryClip.gameName}
                  </h2>
                  <p className="mt-1 font-mono text-xs text-zinc-400">
                    {galleryClip.fileName}
                  </p>
                  <div className="mt-3 flex flex-wrap items-center justify-center gap-2.5">
                    <span className="font-mono text-xs text-zinc-400">
                      {formatDuration(galleryClip.durationSec)} •{" "}
                      {formatBytes(galleryClip.sizeBytes)}
                    </span>
                    {renderStatusBadge(galleryClip.status)}
                  </div>
                </div>
              )
            ) : null}

            {/* Horizontal Strip */}
            <div className="flex gap-2.5 overflow-x-auto pb-2">
              {activeItems.map((clip) => {
                const selected = clip.id === galleryClip?.id;
                return (
                  <button
                    key={clip.id}
                    type="button"
                    onClick={() => {
                      setVideoErrorId(null);
                      setSelectedClipId(clip.id);
                    }}
                    className={`group flex w-48 shrink-0 items-center gap-2.5 rounded-xl border p-2.5 text-left transition cursor-pointer ${
                      selected
                        ? "border-[#FF6A00] bg-[#FF6A00]/12"
                        : "border-white/[0.08] bg-[#121216] hover:border-white/25"
                    }`}
                  >
                    <div className="relative shrink-0">
                      <AppLogo
                        name={clip.gameName}
                        src={findIconSrc(clip.gameName, clip.gameId)}
                        className="size-9 rounded-lg"
                      />
                      {clip.mediaUrl ? (
                        <span className="absolute -right-1 -bottom-1 flex size-4 items-center justify-center rounded-full bg-black/90 ring-1 ring-white/20">
                          <Play className="size-2 fill-[#FF6A00] text-[#FF6A00]" />
                        </span>
                      ) : null}
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-xs font-medium text-white">
                        {clip.gameName}
                      </p>
                      <p className="truncate font-mono text-[10px] text-zinc-500">
                        {formatDuration(clip.durationSec)} •{" "}
                        {formatBytes(clip.sizeBytes)}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </motion.div>
        ) : !activeFolder ? (
          /* LEVEL 1: Date Folders (Grid or List Mode) */
          viewMode === "list" ? (
            <motion.div
              key="folders-list"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="overflow-hidden rounded-2xl border border-white/[0.08] bg-[#0d0d11]"
            >
              {dateFolders.map((folder) => (
                <button
                  key={folder.dateKey}
                  type="button"
                  onClick={() => {
                    setOpenDateKey(folder.dateKey);
                    setSelectedAppFilter(null);
                  }}
                  className="flex w-full items-center justify-between gap-4 border-b border-white/[0.06] px-4 py-3.5 text-left transition last:border-b-0 hover:bg-white/[0.03] cursor-pointer"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex -space-x-1.5">
                      {folder.games.slice(0, 4).map((appName, i) => (
                        <AppLogo
                          key={`${appName}-${i}`}
                          name={appName}
                          src={findIconSrc(appName)}
                          className="size-7 rounded-lg ring-2 ring-[#0d0d11]"
                        />
                      ))}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-white">
                        {folder.title}
                      </p>
                      <p className="truncate font-mono text-[11px] text-zinc-400">
                        {folder.subtitle}
                      </p>
                    </div>
                  </div>
                  <ChevronRight className="size-4 shrink-0 text-zinc-500" />
                </button>
              ))}
            </motion.div>
          ) : (
            <motion.div
              key="folders-grid"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.25 }}
              className="grid grid-cols-1 justify-items-center gap-8 pt-2 lg:grid-cols-2"
            >
              {dateFolders.map((folder) => (
                <IconFolder
                  key={folder.dateKey}
                  title={folder.title}
                  subtitle={folder.subtitle}
                  tags={folder.games}
                  icons={folder.icons}
                  theme={themeTone}
                  onOpen={() => {
                    setOpenDateKey(folder.dateKey);
                    setSelectedAppFilter(null);
                  }}
                  onIconClick={(icon) => {
                    setOpenDateKey(folder.dateKey);
                    setSelectedAppFilter(icon.label ?? null);
                  }}
                />
              ))}
            </motion.div>
          )
        ) : (
          /* LEVEL 2: Inside Selected Date Folder (Grid Cards OR List Rows) */
          <motion.div
            key={`folder-${activeFolder.dateKey}`}
            initial={{ opacity: 0, x: 16 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -16 }}
            transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
            className="space-y-5"
          >
            {/* Breadcrumb + App/Game Filter Chips */}
            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setOpenDateKey(null);
                    setSelectedAppFilter(null);
                  }}
                  className="inline-flex h-9 items-center gap-1.5 rounded-full border border-white/15 bg-[#141418] px-3.5 text-xs font-medium text-white transition hover:border-white/30 cursor-pointer"
                >
                  <ArrowLeft className="size-3.5" />
                  <span>All Folders</span>
                </button>
                <span className="font-mono text-xs text-zinc-400">
                  {activeFolder.subtitle}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setSelectedAppFilter(null)}
                  className={`rounded-full border px-3 py-1 text-xs font-medium transition cursor-pointer ${
                    !selectedAppFilter
                      ? "border-[#FF6A00] bg-[#FF6A00] text-white"
                      : "border-white/10 bg-[#141418] text-zinc-400 hover:text-white"
                  }`}
                >
                  All ({activeFolder.items.length})
                </button>
                {activeFolder.games.map((appName) => {
                  const active =
                    selectedAppFilter?.toLowerCase() === appName.toLowerCase();
                  const count = activeFolder.items.filter(
                    (i) => i.gameName.toLowerCase() === appName.toLowerCase(),
                  ).length;
                  return (
                    <button
                      key={appName}
                      type="button"
                      onClick={() => setSelectedAppFilter(appName)}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition cursor-pointer ${
                        active
                          ? "border-[#FF6A00] bg-[#FF6A00] text-white"
                          : "border-white/10 bg-[#141418] text-zinc-300 hover:border-white/25 hover:text-white"
                      }`}
                    >
                      <AppLogo
                        name={appName}
                        src={findIconSrc(appName)}
                        className="size-4 rounded"
                      />
                      <span>
                        {appName} ({count})
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {viewMode === "grid" ? (
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
                {visibleChunks.map((item) => (
                  <div
                    key={item.id}
                    onDoubleClick={() => openClipPlayer(item)}
                    title={
                      item.mediaUrl
                        ? "Double-click to play video"
                        : "Sample preview item"
                    }
                    className={`group rounded-2xl border border-white/[0.08] bg-[#0d0d11] p-4 transition ${
                      item.mediaUrl
                        ? "cursor-pointer hover:border-[#FF6A00]/50 hover:bg-[#121218]"
                        : "hover:border-white/20"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-3">
                        <div className="relative shrink-0">
                          <AppLogo
                            name={item.gameName}
                            src={findIconSrc(item.gameName, item.gameId)}
                            className="size-11 rounded-xl"
                          />
                          {item.mediaUrl ? (
                            <span className="absolute -right-1 -bottom-1 flex size-5 items-center justify-center rounded-full bg-black/90 ring-1 ring-white/20 transition group-hover:bg-[#FF6A00]">
                              <Play className="size-2.5 fill-white text-white" />
                            </span>
                          ) : null}
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-white">
                            {item.gameName}
                          </p>
                          <p className="truncate font-mono text-[11px] text-zinc-500">
                            {item.fileName}
                          </p>
                        </div>
                      </div>
                      {renderStatusBadge(item.status)}
                    </div>

                    <div className="mt-4 flex items-center justify-between border-t border-white/[0.06] pt-3 font-mono text-[11px] text-zinc-400">
                      <span>{formatDuration(item.durationSec)}</span>
                      <span>{formatBytes(item.sizeBytes)}</span>
                      <span>
                        {item.mediaUrl
                          ? "Double-click"
                          : new Date(item.createdAt).toLocaleTimeString([], {
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="overflow-hidden rounded-2xl border border-white/[0.08] bg-[#0d0d11]">
                {visibleChunks.map((item) => (
                  <div
                    key={item.id}
                    onDoubleClick={() => openClipPlayer(item)}
                    title={
                      item.mediaUrl
                        ? "Double-click to play video"
                        : "Sample preview item"
                    }
                    className={`group flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] px-4 py-3 text-xs last:border-b-0 transition ${
                      item.mediaUrl
                        ? "cursor-pointer hover:bg-[#FF6A00]/[0.07]"
                        : "hover:bg-white/[0.02]"
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="relative shrink-0">
                        <AppLogo
                          name={item.gameName}
                          src={findIconSrc(item.gameName, item.gameId)}
                          className="size-8 rounded-lg"
                        />
                        {item.mediaUrl ? (
                          <span className="absolute -right-1 -bottom-1 flex size-4 items-center justify-center rounded-full bg-black/90 ring-1 ring-white/20 transition group-hover:bg-[#FF6A00]">
                            <Play className="size-2 fill-white text-white" />
                          </span>
                        ) : null}
                      </div>
                      <div className="min-w-0">
                        <p className="font-medium text-white">
                          {item.gameName}
                        </p>
                        <p className="truncate font-mono text-[11px] text-zinc-500">
                          {item.fileName}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-4 font-mono text-[11px] text-zinc-400">
                      <span>{formatDuration(item.durationSec)}</span>
                      <span>{formatBytes(item.sizeBytes)}</span>
                      {renderStatusBadge(item.status)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Double-Click Video Player Modal (for Grid, List, Columns modes) */}
      <AnimatePresence>
        {playingClip ? (
          <motion.div
            key="video-modal"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setPlayingClip(null)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-md sm:p-8"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 10 }}
              transition={{ duration: 0.18 }}
              onClick={(e) => e.stopPropagation()}
              className="flex w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#0b0b0f] shadow-2xl"
            >
              {/* Modal Header */}
              <div className="flex items-center justify-between gap-3 border-b border-white/[0.08] px-4 py-3">
                <div className="flex min-w-0 items-center gap-3">
                  <AppLogo
                    name={playingClip.gameName}
                    src={findIconSrc(playingClip.gameName, playingClip.gameId)}
                    className="size-8 shrink-0 rounded-lg"
                  />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-white">
                      {playingClip.gameName}
                    </p>
                    <p className="truncate font-mono text-[11px] text-zinc-400">
                      {playingClip.fileName}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {playingClip.path ? (
                    <button
                      type="button"
                      onClick={() => openExternal(playingClip)}
                      className="inline-flex h-8 items-center gap-1.5 rounded-full border border-white/15 bg-[#141419] px-3 text-xs font-medium text-zinc-200 transition hover:border-[#FF6A00] hover:text-white cursor-pointer"
                    >
                      <ExternalLink className="size-3.5" />
                      <span>External</span>
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => setPlayingClip(null)}
                    aria-label="Close player"
                    className="grid size-8 place-items-center rounded-full border border-white/15 bg-[#141419] text-zinc-300 transition hover:border-white/35 hover:text-white cursor-pointer"
                  >
                    <X className="size-4" />
                  </button>
                </div>
              </div>

              {/* Video Stage */}
              <div className="relative flex aspect-video max-h-[72vh] w-full items-center justify-center bg-black">
                {videoErrorId === playingClip.id ? (
                  <div className="flex flex-col items-center gap-3 p-6 text-center">
                    <Film className="size-9 text-zinc-500" />
                    <p className="text-sm text-zinc-300">
                      Could not decode this clip inside the app window.
                    </p>
                    <button
                      type="button"
                      onClick={() => openExternal(playingClip)}
                      className="inline-flex items-center gap-1.5 rounded-full bg-[#FF6A00] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#e55f00] cursor-pointer"
                    >
                      <ExternalLink className="size-3.5" />
                      <span>Open in Windows Media Player</span>
                    </button>
                  </div>
                ) : (
                  <video
                    key={playingClip.id}
                    src={playingClip.mediaUrl}
                    controls
                    autoPlay
                    playsInline
                    onError={() => setVideoErrorId(playingClip.id)}
                    className="h-full w-full bg-black object-contain"
                  />
                )}
              </div>

              {/* Footer Info + Prev/Next */}
              {(() => {
                const playable = activeItems.filter((i) => Boolean(i.mediaUrl));
                const idx = playable.findIndex((i) => i.id === playingClip.id);
                const prev = idx > 0 ? playable[idx - 1] : null;
                const next =
                  idx >= 0 && idx < playable.length - 1
                    ? playable[idx + 1]
                    : null;
                return (
                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.08] px-4 py-2.5 font-mono text-[11px] text-zinc-400">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span>{formatDuration(playingClip.durationSec)}</span>
                      <span>•</span>
                      <span>{formatBytes(playingClip.sizeBytes)}</span>
                      {playingClip.resolution && playingClip.fps ? (
                        <>
                          <span>•</span>
                          <span>
                            {playingClip.resolution} {playingClip.fps}fps
                          </span>
                        </>
                      ) : null}
                      {playingClip.encoderUsed ? (
                        <>
                          <span>•</span>
                          <span>{playingClip.encoderUsed}</span>
                        </>
                      ) : null}
                      {renderStatusBadge(playingClip.status)}
                    </div>

                    {playable.length > 1 ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={!prev}
                          onClick={() => prev && openClipPlayer(prev)}
                          className="inline-flex h-7 items-center gap-1 rounded-full border border-white/15 bg-[#141419] px-2.5 text-[11px] text-zinc-200 transition hover:border-white/30 disabled:opacity-35 cursor-pointer"
                        >
                          <ChevronLeft className="size-3.5" />
                          <span>Prev</span>
                        </button>
                        <button
                          type="button"
                          disabled={!next}
                          onClick={() => next && openClipPlayer(next)}
                          className="inline-flex h-7 items-center gap-1 rounded-full border border-white/15 bg-[#141419] px-2.5 text-[11px] text-zinc-200 transition hover:border-white/30 disabled:opacity-35 cursor-pointer"
                        >
                          <span>Next</span>
                          <ChevronRight className="size-3.5" />
                        </button>
                      </div>
                    ) : null}
                  </div>
                );
              })()}
            </motion.div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
