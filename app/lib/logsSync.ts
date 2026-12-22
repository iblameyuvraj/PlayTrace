import { supabase } from "@/components/supabase/client";
import type { LogEntry } from "@/vite-env";

const pushedIds = new Set<string>();
let bufferedRows: Record<string, unknown>[] = [];
let flushTimer: number | null = null;
let lastSyncError: string | null = null;
let totalSyncedCount = 0;

function toDbRow(profileId: string, entry: LogEntry) {
  const isError = entry.level === "error";
  return {
    id: entry.id,
    profile_id: profileId,
    level: entry.level,
    tag: entry.tag,
    tag_color: entry.tagColor,
    message: entry.message,
    meta: entry.meta || {},
    // Dedicated column populated only for prioritized error logs
    error_logs: isError
      ? entry.error_logs ?? {
          severity: entry.priority >= 3 ? "critical" : "high",
          tag: entry.tag,
          message: entry.message,
          context: entry.meta || {},
          captured_at: entry.createdAt,
        }
      : null,
    priority: entry.priority ?? (isError ? 2 : 0),
    created_at: entry.createdAt,
  };
}

export function getLogSyncState() {
  return {
    lastSyncError,
    totalSyncedCount,
    pendingBatchCount: bufferedRows.length,
  };
}

export async function flushLogBatch(): Promise<void> {
  if (!supabase || bufferedRows.length === 0) return;
  const batch = bufferedRows.splice(0, 25);
  const { error } = await supabase
    .from("logs")
    .upsert(batch, { onConflict: "id", ignoreDuplicates: true });

  if (error) {
    lastSyncError = error.message;
    // Keep up to 100 rows for retry
    bufferedRows = [...batch, ...bufferedRows].slice(0, 100);
    return;
  }

  lastSyncError = null;
  totalSyncedCount += batch.length;
}

/**
 * Push a log entry to Supabase `public.logs`:
 * - Error logs (`level === "error"`) bypass batching and push immediately with `error_logs`.
 * - Normal logs batch cleanly every 10s.
 */
export async function syncLogEntryToSupabase(
  profileId: string | null | undefined,
  entry: LogEntry,
): Promise<void> {
  if (!supabase || !profileId || pushedIds.has(entry.id)) return;
  pushedIds.add(entry.id);
  if (pushedIds.size > 1000) {
    const oldest = pushedIds.values().next().value;
    if (oldest) pushedIds.delete(oldest);
  }

  const row = toDbRow(profileId, entry);

  // Priority path: immediately push errors into Supabase `logs` + `error_logs` column
  if (entry.level === "error") {
    const { error } = await supabase
      .from("logs")
      .upsert([row], { onConflict: "id", ignoreDuplicates: true });
    if (error) {
      lastSyncError = error.message;
      bufferedRows.unshift(row);
    } else {
      lastSyncError = null;
      totalSyncedCount += 1;
    }
    return;
  }

  bufferedRows.push(row);
  if (bufferedRows.length >= 15) {
    await flushLogBatch();
  }
}

export function startSupabaseLogSync(profileId: string) {
  if (!supabase || !profileId) return () => {};

  // Catch up any recent unsynced error logs immediately on login/launch
  window.electronAPI
    ?.listLogs?.({ limit: 40 })
    .then(({ items }) => {
      const errorsFirst = [...items].sort((a, b) => b.priority - a.priority);
      for (const entry of errorsFirst) {
        if (entry.level === "error") {
          syncLogEntryToSupabase(profileId, entry).catch(() => {});
        }
      }
    })
    .catch(() => {});

  const unsub = window.electronAPI?.onLogEntry?.((entry) => {
    syncLogEntryToSupabase(profileId, entry).catch(() => {});
  });

  if (flushTimer) window.clearInterval(flushTimer);
  flushTimer = window.setInterval(() => {
    flushLogBatch().catch(() => {});
  }, 10000);

  return () => {
    unsub?.();
    if (flushTimer) {
      window.clearInterval(flushTimer);
      flushTimer = null;
    }
  };
}

export async function emitAppLog(payload: {
  level?: LogEntry["level"];
  tag: string;
  message: string;
  meta?: Record<string, unknown>;
}): Promise<void> {
  try {
    await window.electronAPI?.writeLog?.(payload);
  } catch {
    // ignore outside Electron
  }
}
