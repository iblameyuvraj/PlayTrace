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
  pin?: string | null;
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
  pin: string;
  location: LocationPayload;
  system_info: SystemInfoPayload;
  tos_accepted: boolean;
  tos_accepted_at: string;
}

export function isValidPin(pin: string): boolean {
  return /^\d{4,6}$/.test(pin.trim());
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

  if (!isValidPin(payload.pin)) {
    return { ok: false, error: "Security PIN must be 4 to 6 digits." };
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

export async function verifyProfilePin(
  userId: string,
  enteredPin: string,
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) {
    return { ok: false, error: "Supabase is not configured in .env." };
  }

  const cleanPin = enteredPin.trim();
  if (!isValidPin(cleanPin)) {
    return { ok: false, error: "Enter a 4 to 6 digit numeric PIN." };
  }

  const { data, error } = await supabase
    .from("profiles")
    .select("pin")
    .eq("id", userId)
    .maybeSingle();

  if (error) {
    return { ok: false, error: error.message };
  }

  const storedPin = typeof data?.pin === "string" ? data.pin.trim() : "";
  if (!storedPin) {
    return { ok: false, error: "No PIN is configured for this profile yet." };
  }

  if (storedPin !== cleanPin) {
    return { ok: false, error: "Incorrect PIN. Access denied." };
  }

  return { ok: true };
}

export async function updateProfilePin(
  userId: string,
  newPin: string,
): Promise<{ ok: boolean; record?: ProfileRecord; error?: string }> {
  if (!supabase) {
    return { ok: false, error: "Supabase is not configured in .env." };
  }

  const cleanPin = newPin.trim();
  if (!isValidPin(cleanPin)) {
    return { ok: false, error: "PIN must be 4 to 6 digits." };
  }

  const { data, error } = await supabase
    .from("profiles")
    .update({ pin: cleanPin })
    .eq("id", userId)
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
