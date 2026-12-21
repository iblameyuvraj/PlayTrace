import type { NativeSystemInfo } from "@/vite-env";

export type SystemInfoPayload = NativeSystemInfo;

async function sha256Hex(input: string): Promise<string> {
  if (typeof crypto !== "undefined" && crypto.subtle) {
    const bytes = new TextEncoder().encode(input);
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }
  return input;
}

export async function collectSystemInfo(): Promise<SystemInfoPayload> {
  if (window.electronAPI?.getSystemInfo) {
    return await window.electronAPI.getSystemInfo();
  }

  const ua = navigator.userAgent || "Unknown";
  const osType = /Mac/i.test(ua)
    ? "macOS"
    : /Win/i.test(ua)
      ? "Windows"
      : /Linux/i.test(ua)
        ? "Linux"
        : "Unknown";

  const ramApprox =
    (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 0;

  const fingerprint = await sha256Hex(
    `${ua}|${navigator.platform}|${screen.width}x${screen.height}|${navigator.hardwareConcurrency || 0}`,
  );

  return {
    os_type: osType,
    os_platform: navigator.platform || "browser",
    os_release: "browser",
    arch: /arm64|aarch64|Apple/i.test(ua) ? "arm64" : "x64",
    hostname: window.location.hostname || "localhost",
    cpu_model: "Detected via Browser",
    cpu_cores: navigator.hardwareConcurrency || 0,
    ram_total_gb: ramApprox,
    ram_free_gb: 0,
    disk_total_gb: null,
    disk_free_gb: null,
    device_fingerprint: fingerprint,
    app_version: __APP_VERSION__,
    collected_at: new Date().toISOString(),
  };
}
