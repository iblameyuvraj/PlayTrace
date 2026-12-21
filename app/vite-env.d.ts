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

export interface LocalRecordingItem {
  id: string;
  fileName: string;
  path: string;
  status: "pending_upload" | "uploaded" | "recording";
  gameName: string;
  gameId?: string;
  durationSec?: number | null;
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

declare global {
  const __APP_VERSION__: string;

  interface Window {
    electronAPI?: {
      isElectron: boolean;
      platform: string;
      getSystemInfo: () => Promise<NativeSystemInfo>;
      discoverApps: () => Promise<DiscoveredApp[]>;
      pickCustomApp: () => Promise<DiscoveredApp | null>;
      resolveAppIcons: (
        targets: AppIconTarget[],
      ) => Promise<Record<string, string>>;
      listRecordings: () => Promise<LocalRecordingsResponse>;
      openRecordingsFolder: (targetPath?: string) => Promise<void>;
    };
  }
}
