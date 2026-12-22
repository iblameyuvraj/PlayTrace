import { useEffect, useMemo, useState, type CSSProperties } from "react";
import {
  Check,
  Gamepad2,
  Loader2,
  Plus,
  RefreshCw,
  Search,
} from "lucide-react";
import { motion } from "framer-motion";
import { ArrowFillButton } from "@/components/ui/ArrowFillButton";
import {
  saveSelectedApps,
  type ProfileRecord,
  type SelectedAppEntry,
} from "@/components/supabase/profiles";
import type { DiscoveredApp } from "@/vite-env";

interface AppSelectorProps {
  profile: ProfileRecord;
  onSaved: (updated: ProfileRecord) => void;
}

type FilterMode = "games" | "all";

export function AppSelector({
  profile,
  onSaved,
}: AppSelectorProps) {
  const [apps, setApps] = useState<DiscoveredApp[]>([]);
  const [scanning, setScanning] = useState(true);
  const [filterMode, setFilterMode] = useState<FilterMode>("games");
  const [search, setSearch] = useState("");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(
    () => new Set((profile.selected_apps ?? []).map((a) => a.id)),
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const runScan = async () => {
    setScanning(true);
    setError(null);
    try {
      if (!window.electronAPI?.discoverApps) {
        setApps([]);
        setError(
          "App discovery requires the Electron desktop app (run npm run electron:dev).",
        );
        return;
      }

      const found = await window.electronAPI.discoverApps();

      // Merge any previously saved custom apps that might not be in standard folders
      const byId = new Map<string, DiscoveredApp>();
      for (const item of found) {
        byId.set(item.id, item);
      }
      for (const saved of profile.selected_apps ?? []) {
        if (!byId.has(saved.id)) {
          byId.set(saved.id, { ...saved, icon: null });
        }
      }

      const merged = Array.from(byId.values());
      setApps(merged);

      // If no auto-tagged games found on this machine, default to "all" non-system apps
      const hasGames = merged.some(
        (a) => a.category === "game" || a.category === "launcher",
      );
      setFilterMode(hasGames ? "games" : "all");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to scan installed apps.",
      );
    } finally {
      setScanning(false);
    }
  };

  useEffect(() => {
    runScan();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleAddCustomApp = async () => {
    if (!window.electronAPI?.pickCustomApp) return;
    const picked = await window.electronAPI.pickCustomApp();
    if (!picked) return;

    setApps((prev) => {
      if (prev.some((a) => a.id === picked.id)) return prev;
      return [picked, ...prev];
    });
    setSelectedIds((prev) => {
      const next = new Set(prev);
      next.add(picked.id);
      return next;
    });
  };

  const gamesCount = useMemo(
    () =>
      apps.filter((a) => a.category === "game" || a.category === "launcher")
        .length,
    [apps],
  );

  const visibleApps = useMemo(() => {
    const q = search.trim().toLowerCase();
    return apps.filter((app) => {
      if (
        filterMode === "games" &&
        app.category !== "game" &&
        app.category !== "launcher"
      ) {
        return false;
      }
      if (!q) return true;
      return (
        app.name.toLowerCase().includes(q) ||
        app.executable.toLowerCase().includes(q)
      );
    });
  }, [apps, filterMode, search]);

  const toggleApp = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectAllVisible = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const app of visibleApps) next.add(app.id);
      return next;
    });
  };

  const clearSelection = () => {
    setSelectedIds(new Set());
  };

  const handleSave = async () => {
    setError(null);
    if (selectedIds.size === 0) {
      setError("Please select at least 1 game or app to record.");
      return;
    }

    const selectedEntries: SelectedAppEntry[] = apps
      .filter((a) => selectedIds.has(a.id))
      .map(({ id, name, executable, path, source, category }) => ({
        id,
        name,
        executable,
        path,
        source,
        category,
      }));

    setSaving(true);
    const res = await saveSelectedApps(profile.id, selectedEntries);
    setSaving(false);

    if (!res.ok || !res.record) {
      setError(res.error || "Failed to save selected apps.");
      return;
    }

    onSaved(res.record);
  };

  return (
    <div className="pt-themed-app relative flex min-h-screen w-full flex-col bg-[#080809] text-white">
      {/* Draggable top strip */}
      <div
        className="pointer-events-auto fixed inset-x-0 top-0 z-30 h-9"
        style={{ WebkitAppRegion: "drag" } as CSSProperties}
      />

      {/* Top Header */}
      <div className="mx-auto w-full max-w-6xl px-6 pt-12 pb-6 sm:px-10">
        <div className="flex flex-col justify-between gap-5 border-b border-white/[0.08] pb-6 lg:flex-row lg:items-end">
          <div>
            <div className="flex items-center gap-2.5">
              <img
                src="./icon.ico"
                alt="PlayTrace"
                draggable={false}
                className="h-7 w-7 object-contain"
              />
              <span className="font-mono text-[11px] uppercase tracking-[0.2em] text-[#FF6A00]">
                {profile.cyber_cafe_name} • Capture Whitelist
              </span>
            </div>
            <h1 className="mt-2.5 text-2xl font-semibold tracking-tight text-white sm:text-[30px]">
              Select games to record.
            </h1>
            <p className="mt-1 text-[13.5px] text-zinc-400">
              Only selected titles are recorded automatically. System tools and
              productivity apps are filtered out.
            </p>
          </div>

          {/* Search + Controls */}
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex h-9 items-center gap-2 rounded-lg border border-white/[0.08] bg-[#141418] px-3 focus-within:border-white/25">
              <Search className="size-3.5 text-zinc-500" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search games..."
                className="w-40 bg-transparent text-xs text-white placeholder:text-zinc-500 focus:outline-none sm:w-48"
              />
            </div>

            <div className="flex rounded-lg border border-white/[0.08] bg-[#121216] p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setFilterMode("games")}
                className={`rounded-md px-2.5 py-1 font-medium transition cursor-pointer ${
                  filterMode === "games"
                    ? "bg-[#FF6A00] text-white"
                    : "text-zinc-400 hover:text-white"
                }`}
              >
                Games ({gamesCount})
              </button>
              <button
                type="button"
                onClick={() => setFilterMode("all")}
                className={`rounded-md px-2.5 py-1 font-medium transition cursor-pointer ${
                  filterMode === "all"
                    ? "bg-white text-black"
                    : "text-zinc-400 hover:text-white"
                }`}
              >
                All ({apps.length})
              </button>
            </div>

            <button
              type="button"
              onClick={handleAddCustomApp}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/12 bg-[#141418] px-3 text-xs font-medium text-zinc-200 transition hover:border-white/30 hover:text-white cursor-pointer"
            >
              <Plus className="size-3.5 text-[#FF6A00]" />
              <span>Add Game</span>
            </button>

            <button
              type="button"
              onClick={runScan}
              disabled={scanning}
              aria-label="Rescan apps"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/12 bg-[#141418] px-3 text-xs text-zinc-300 transition hover:border-white/30 hover:text-white disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw
                className={`size-3.5 ${scanning ? "animate-spin text-[#FF6A00]" : ""}`}
              />
              <span>Scan</span>
            </button>
          </div>
        </div>

        {error ? (
          <div className="mt-4 rounded-lg border border-red-500/35 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-200">
            {error}
          </div>
        ) : null}

        {/* Quick selection row */}
        {!scanning && visibleApps.length > 0 ? (
          <div className="mt-4 flex items-center justify-between text-xs text-zinc-400">
            <span>
              Showing {visibleApps.length}{" "}
              {filterMode === "games" ? "detected games" : "installed apps"}
            </span>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={selectAllVisible}
                className="text-zinc-300 hover:text-white cursor-pointer"
              >
                Select all
              </button>
              <span className="text-zinc-700">•</span>
              <button
                type="button"
                onClick={clearSelection}
                className="text-zinc-400 hover:text-white cursor-pointer"
              >
                Clear
              </button>
            </div>
          </div>
        ) : null}
      </div>

      {/* Main Grid */}
      <div className="mx-auto w-full max-w-6xl flex-1 px-6 pb-28 sm:px-10">
        {scanning ? (
          <div className="flex min-h-[320px] flex-col items-center justify-center gap-3">
            <Loader2 className="size-6 animate-spin text-[#FF6A00]" />
            <p className="font-mono text-xs uppercase tracking-widest text-zinc-400">
              Scanning installed games &amp; logos...
            </p>
          </div>
        ) : visibleApps.length === 0 ? (
          <div className="flex min-h-[300px] flex-col items-center justify-center rounded-2xl border border-dashed border-white/12 bg-[#0c0c10] p-8 text-center">
            <Gamepad2 className="size-8 text-zinc-500" />
            <h2 className="mt-3 text-base font-medium text-white">
              {filterMode === "games"
                ? "No games auto-detected in standard folders"
                : "No matching apps found"}
            </h2>
            <p className="mt-1 max-w-md text-xs text-zinc-400">
              {filterMode === "games"
                ? "If your game is installed in a custom directory, switch to All apps or click Add Game to browse its .app / .exe."
                : "Try clearing the search filter or adding a custom game manually."}
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
              {filterMode === "games" && apps.length > 0 ? (
                <button
                  type="button"
                  onClick={() => setFilterMode("all")}
                  className="rounded-full border border-white/15 bg-white/5 px-4 py-2 text-xs font-medium text-white hover:bg-white/10 cursor-pointer"
                >
                  Show All Installed Apps ({apps.length})
                </button>
              ) : null}
              <button
                type="button"
                onClick={handleAddCustomApp}
                className="rounded-full bg-[#FF6A00] px-4 py-2 text-xs font-semibold text-white hover:bg-[#e55f00] cursor-pointer"
              >
                + Add Custom Game
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {visibleApps.map((app, idx) => {
              const selected = selectedIds.has(app.id);
              return (
                <motion.button
                  key={app.id}
                  type="button"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{
                    duration: 0.22,
                    delay: Math.min(idx * 0.02, 0.3),
                  }}
                  onClick={() => toggleApp(app.id)}
                  className={`group relative flex items-center gap-3.5 rounded-xl border p-3.5 text-left transition cursor-pointer ${
                    selected
                      ? "border-[#FF6A00] bg-[#FF6A00]/[0.09] shadow-[0_0_0_1px_rgba(255,106,0,0.25)]"
                      : "border-white/[0.08] bg-[#111115] hover:border-white/20 hover:bg-[#15151a]"
                  }`}
                >
                  {/* Real App Icon */}
                  <div className="flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-[#18181f]">
                    {app.icon ? (
                      <img
                        src={app.icon}
                        alt={app.name}
                        draggable={false}
                        className="size-10 object-contain"
                      />
                    ) : (
                      <Gamepad2 className="size-5 text-zinc-400" />
                    )}
                  </div>

                  {/* Name & Source */}
                  <div className="min-w-0 flex-1 pr-6">
                    <p className="truncate text-[13.5px] font-medium text-white">
                      {app.name}
                    </p>
                    <div className="mt-1 flex items-center gap-1.5">
                      <span className="rounded bg-white/[0.07] px-1.5 py-0.5 font-mono text-[10px] uppercase text-zinc-300">
                        {app.source === "steam" ||
                        app.source === "epic" ||
                        app.source === "riot"
                          ? app.source
                          : app.category}
                      </span>
                      <span className="truncate font-mono text-[10.5px] text-zinc-500">
                        {app.executable}
                      </span>
                    </div>
                  </div>

                  {/* Check Indicator */}
                  <span
                    className={`absolute right-3 top-3 flex size-5 items-center justify-center rounded-full border transition ${
                      selected
                        ? "border-[#FF6A00] bg-[#FF6A00] text-white"
                        : "border-white/20 bg-black/40 text-transparent group-hover:border-white/35"
                    }`}
                  >
                    <Check className="size-3" strokeWidth={3} />
                  </span>
                </motion.button>
              );
            })}
          </div>
        )}
      </div>

      {/* Bottom Sticky Action Bar */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-white/[0.08] bg-[#080809]/95 backdrop-blur-xl">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-6 py-3.5 sm:px-10">
          <span className="font-mono text-xs text-zinc-400">
            <strong className="text-white">{selectedIds.size}</strong> selected
          </span>

          <ArrowFillButton
            type="button"
            onClick={handleSave}
            btnText={saving ? "Saving..." : "Save & Continue"}
            loading={saving}
            bgColor="#ffffff"
            textColor="#09090b"
            fillBgColor="#ff6a00"
            fillTextColor="#ffffff"
            hoverFillBgColor="#ff6a00"
            hoverFillTextColor="#ffffff"
            arrowColor="#ffffff"
            hoverArrowColor="#ffffff"
          />
        </div>
      </div>
    </div>
  );
}
