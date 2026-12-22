import { supabase } from "@/components/supabase/client";
import type { LocationPayload } from "@/lib/location";
import type { SystemInfoPayload } from "@/lib/systemInfo";

export type PinRole = "master" | "user";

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
  master_pin?: string | null;
  user_pin?: string | null;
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
  master_pin: string;
  user_pin?: string | null;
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

  const cleanMaster = payload.master_pin.trim();
  const cleanUser = payload.user_pin?.trim() || null;

  if (!isValidPin(cleanMaster)) {
    return { ok: false, error: "Master PIN must be 4 to 6 digits." };
  }

  if (cleanUser && !isValidPin(cleanUser)) {
    return { ok: false, error: "User PIN must be 4 to 6 digits." };
  }

  if (cleanUser && cleanUser === cleanMaster) {
    return {
      ok: false,
      error: "User PIN cannot be the same as Master PIN.",
    };
  }

  const { data, error } = await supabase
    .from("profiles")
    .upsert(
      { ...payload, master_pin: cleanMaster, user_pin: cleanUser },
      { onConflict: "id" },
    )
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
): Promise<{ ok: boolean; role?: PinRole; error?: string }> {
  if (!supabase) {
    return { ok: false, error: "Supabase is not configured in .env." };
  }

  const cleanPin = enteredPin.trim();
  if (!isValidPin(cleanPin)) {
    return { ok: false, error: "Enter a 4 to 6 digit numeric PIN." };
  }

  const { data, error } = await supabase
    .from("profiles")
    .select("master_pin, user_pin")
    .eq("id", userId)
    .maybeSingle();

  if (error) {
    return { ok: false, error: error.message };
  }

  const storedMaster =
    typeof data?.master_pin === "string" ? data.master_pin.trim() : "";
  const storedUser =
    typeof data?.user_pin === "string" ? data.user_pin.trim() : "";

  if (!storedMaster && !storedUser) {
    return { ok: false, error: "No PIN is configured for this profile yet." };
  }

  if (storedMaster && storedMaster === cleanPin) {
    return { ok: true, role: "master" };
  }

  if (storedUser && storedUser === cleanPin) {
    return { ok: true, role: "user" };
  }

  return { ok: false, error: "Incorrect PIN. Access denied." };
}

export async function updateProfilePins(
  userId: string,
  pins: { master_pin?: string; user_pin?: string | null },
): Promise<{ ok: boolean; record?: ProfileRecord; error?: string }> {
  if (!supabase) {
    return { ok: false, error: "Supabase is not configured in .env." };
  }

  const patch: Record<string, string | null> = {};

  if (typeof pins.master_pin === "string") {
    const cleanMaster = pins.master_pin.trim();
    if (!isValidPin(cleanMaster)) {
      return { ok: false, error: "Master PIN must be 4 to 6 digits." };
    }
    patch.master_pin = cleanMaster;
  }

  if (pins.user_pin !== undefined) {
    const cleanUser = pins.user_pin?.trim() || null;
    if (cleanUser && !isValidPin(cleanUser)) {
      return { ok: false, error: "User PIN must be 4 to 6 digits." };
    }
    patch.user_pin = cleanUser;
  }

  // Ensure master_pin and user_pin remain distinct when both exist
  if (patch.master_pin || patch.user_pin !== undefined) {
    const { data: current } = await supabase
      .from("profiles")
      .select("master_pin, user_pin")
      .eq("id", userId)
      .maybeSingle();
    const effectiveMaster = (
      patch.master_pin ??
      current?.master_pin ??
      ""
    ).trim();
    const effectiveUser = (
      patch.user_pin !== undefined
        ? patch.user_pin ?? ""
        : current?.user_pin ?? ""
    ).trim();

    if (effectiveMaster && effectiveUser && effectiveMaster === effectiveUser) {
      return {
        ok: false,
        error: "User PIN must be different from Master PIN.",
      };
    }
  }

  const { data, error } = await supabase
    .from("profiles")
    .update(patch)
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
