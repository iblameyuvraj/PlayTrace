import { supabase } from "@/components/supabase/client";
import type { LocationPayload } from "@/lib/location";
import type { SystemInfoPayload } from "@/lib/systemInfo";

export interface SelectedAppEntry {
  id: string;
  name: string;
  executable: string;
  path: string;
  source: "steam" | "epic" | "riot" | "macos" | "windows" | "custom";
  category: "game" | "launcher" | "app";
}

export interface ProfileRecord {
  id: string;
  email: string | null;
  cyber_cafe_name: string;
  mobile_number: string;
  location: LocationPayload;
  system_info: SystemInfoPayload;
  selected_apps: SelectedAppEntry[];
  tos_accepted: boolean;
  tos_accepted_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface UpsertProfileInput {
  id: string;
  email: string | null;
  cyber_cafe_name: string;
  mobile_number: string;
  location: LocationPayload;
  system_info: SystemInfoPayload;
  tos_accepted: boolean;
  tos_accepted_at: string;
}

export async function getProfile(userId: string): Promise<ProfileRecord | null> {
  if (!supabase) return null;

  const { data, error } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", userId)
    .maybeSingle();

  if (error) {
    console.error("[PlayTrace] getProfile error:", error.message);
    return null;
  }

  return (data as ProfileRecord | null) ?? null;
}

export async function upsertProfile(
  payload: UpsertProfileInput,
): Promise<{ ok: boolean; record?: ProfileRecord; error?: string }> {
  if (!supabase) {
    return { ok: false, error: "Supabase is not configured in .env." };
  }

  if (!/^\d{10}$/.test(payload.mobile_number)) {
    return { ok: false, error: "Mobile number must be exactly 10 digits." };
  }

  const { data, error } = await supabase
    .from("profiles")
    .upsert(payload, { onConflict: "id" })
    .select("*")
    .single();

  if (error) {
    return { ok: false, error: error.message };
  }

  return { ok: true, record: data as ProfileRecord };
}

export async function saveSelectedApps(
  userId: string,
  apps: SelectedAppEntry[],
): Promise<{ ok: boolean; record?: ProfileRecord; error?: string }> {
  if (!supabase) {
    return { ok: false, error: "Supabase is not configured in .env." };
  }

  const sanitized = apps.map(({ id, name, executable, path, source, category }) => ({
    id,
    name,
    executable,
    path,
    source,
    category,
  }));

  const { data, error } = await supabase
    .from("profiles")
    .update({ selected_apps: sanitized })
    .eq("id", userId)
    .select("*")
    .single();

  if (error) {
    return { ok: false, error: error.message };
  }

  return { ok: true, record: data as ProfileRecord };
}
