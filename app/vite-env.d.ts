/// <reference types="vite/client" />

export interface NativeSystemInfo {
  os_type: string;
  os_platform: string;
  os_release: string;
  arch: string;
  hostname: string;
  cpu_model: string;
  cpu_cores: number;
  ram_total_gb: number;
  ram_free_gb: number;
  disk_total_gb: number | null;
  disk_free_gb: number | null;
  device_fingerprint: string;
  app_version: string;
  collected_at: string;
}

export interface DiscoveredApp {
  id: string;
  name: string;
  executable: string;
  path: string;
  source: "steam" | "epic" | "riot" | "macos" | "windows" | "custom";
  category: "game" | "launcher" | "app";
  icon: string | null;
}

export interface CaptureSettings {
  resolution: "720p" | "1080p";
  fps: 30 | 60;
  chunkMinutes: 5 | 10;
  maxBufferGb: number;
  pauseUploadsWhileGaming: boolean;
  allowSoftwareFallback: boolean;
}

export interface RecorderStatus {
  state: "idle" | "probing" | "recording" | "stopping" | "error";
  ffmpegOk: boolean;
  ffmpegVersion: string | null;
  ffmpegError: string | null;
  encoder: string | null;
  captureMode: "gfxcapture" | "ddagrab" | "avfoundation";
  screenPermission?: "granted" | "denied" | "restricted" | "not-determined" | "unknown";
  activeGame: {
    name: string;
    id: string;
    sessionId: string;
    startedAt: string;
    isManualTest: boolean;
  } | null;
  systemCpuPct: number;
  recorderCpuPct: number;
  encodingSpeed: number | null;
  liveFps: number;
  elapsedSec: number;
  lowerProfileHint: boolean;
  pendingUploadBytes: number;
  totalBufferBytes: number;
  freeDiskGb: number | null;
  settings: Partial<CaptureSettings>;
  lastError: string | null;
  alert: string | null;
  watcherActive: boolean;
  isGameFocused: boolean;
  activeWindowExe: string | null;
  detectedGame: {
    id: string;
    name: string;
    executable: string;
  } | null;
  upload: {
    status: "idle" | "paused_gaming" | "awaiting_endpoint";
    readyCount: number;
    readyBytes: number;
  };
}

export interface LocalRecordingItem {
  id: string;
  fileName: string;
  path: string;
  mediaUrl?: string;
  status: "pending_upload" | "uploaded" | "recording";
  gameName: string;
  gameId?: string;
  durationSec?: number | null;
  encoderUsed?: string | null;
  fps?: number | null;
  resolution?: string | null;
  bitrateKbps?: number | null;
  avgCpuPct?: number | null;
  sha256?: string | null;
  sessionId?: string | null;
  sizeBytes: number;
  createdAt: string;
}

export interface LocalRecordingsResponse {
  bufferDir: string;
  items: LocalRecordingItem[];
}

export interface AppIconTarget {
  id?: string;
  name?: string;
  path?: string;
}

export interface NetworkSignalInfo {
  online: boolean;
  rttMs: number | null;
  bars: number;
  label: "Excellent" | "Good" | "Fair" | "Weak" | "Offline";
}

export interface LogErrorPayload {
  severity: "high" | "critical";
  tag: string;
  message: string;
  code: string | null;
  stack: string | null;
  context: Record<string, unknown>;
  captured_at: string;
}

export interface LogEntry {
  id: string;
  level: "info" | "warn" | "error" | "success" | "debug";
  tag: string;
  tagColor: string;
  message: string;
  meta: Record<string, unknown>;
  error_logs: LogErrorPayload | null;
  priority: number;
  createdAt: string;
}

declare global {
  const __APP_VERSION__: string;

  interface Window {
    electronAPI?: {
      isElectron: boolean;
      platform: string;
      getSystemInfo: () => Promise<NativeSystemInfo>;
      openScreenPermissionSettings: () => Promise<void>;
      discoverApps: () => Promise<DiscoveredApp[]>;
      pickCustomApp: () => Promise<DiscoveredApp | null>;
      resolveAppIcons: (
        targets: AppIconTarget[],
      ) => Promise<Record<string, string>>;
      syncSelectedApps: (
        apps: Omit<DiscoveredApp, "icon">[],
      ) => Promise<{ ok: boolean; count: number }>;
      listRecordings: () => Promise<LocalRecordingsResponse>;
      openRecordingsFolder: (targetPath?: string) => Promise<void>;
      openRecordingFile: (targetPath: string) => Promise<boolean>;
      getSettings: () => Promise<CaptureSettings>;
      updateSettings: (
        patch: Partial<CaptureSettings>,
      ) => Promise<CaptureSettings | null>;
      getRecorderStatus: () => Promise<RecorderStatus>;
      probeEncoder: (force?: boolean) => Promise<{
        ok: boolean;
        encoder: string | null;
        error?: string;
      }>;
      startTestRecording: () => Promise<{ ok: boolean; error?: string }>;
      stopRecording: () => Promise<{ ok: boolean }>;
      showMainWindow: () => Promise<void>;
      getAutoLaunch: () => Promise<{ enabled: boolean; isPackaged: boolean }>;
      setAutoLaunch: (
        enabled: boolean,
      ) => Promise<{ enabled: boolean; isPackaged: boolean }>;
      checkNetworkSignal: () => Promise<NetworkSignalInfo>;
      listLogs: (opts?: {
        limit?: number;
        level?: string | null;
        tag?: string | null;
      }) => Promise<{ items: LogEntry[]; logFilePath: string }>;
      writeLog: (payload: {
        level?: LogEntry["level"];
        tag: string;
        message: string;
        meta?: Record<string, unknown>;
      }) => Promise<LogEntry | null>;
      clearLogs: () => Promise<{ ok: boolean }>;
      openLogsFolder: () => Promise<void>;
      onLogEntry: (callback: (entry: LogEntry) => void) => () => void;
      getOverlayEnabled: () => Promise<boolean>;
      setOverlayEnabled: (enabled: boolean) => Promise<boolean>;
      setOverlayExpanded: (expanded: boolean) => Promise<boolean>;
      overlayDragStart: () => void;
      overlayDragMove: (deltaY: number) => void;
      overlayDragEnd: () => void;
      onOverlayExpanded: (
        callback: (expanded: boolean) => void,
      ) => () => void;
      onRecorderStatus: (
        callback: (status: RecorderStatus) => void,
      ) => () => void;
      onLockRequested: (callback: () => void) => () => void;
    };
  }
}
