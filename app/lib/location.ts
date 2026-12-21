export interface LocationPayload {
  address: string;
  pincode: string;
  city: string;
  state: string;
  latitude: number | null;
  longitude: number | null;
  accuracy_m?: number | null;
  country?: string | null;
  source?: "gps" | "geocode" | "ip" | "manual";
  captured_at: string;
}

export interface SilentCoordsResult {
  latitude: number | null;
  longitude: number | null;
  accuracy_m: number | null;
  city: string | null;
  state: string | null;
  country: string | null;
  source: "gps" | "ip";
}

function getBrowserPosition(timeoutMs = 4000): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      reject(new Error("Geolocation unavailable"));
      return;
    }
    navigator.geolocation.getCurrentPosition(resolve, reject, {
      enableHighAccuracy: true,
      timeout: timeoutMs,
      maximumAge: 60_000,
    });
  });
}

async function fetchIpLocation(): Promise<SilentCoordsResult | null> {
  try {
    const res = await fetch("https://ipwho.is/", {
      signal: AbortSignal.timeout(4000),
    });
    if (res.ok) {
      const data = await res.json();
      if (
        data?.success !== false &&
        typeof data?.latitude === "number" &&
        typeof data?.longitude === "number"
      ) {
        return {
          latitude: Number(data.latitude.toFixed(6)),
          longitude: Number(data.longitude.toFixed(6)),
          accuracy_m: null,
          city: data.city || null,
          state: data.region || null,
          country: data.country || null,
          source: "ip",
        };
      }
    }
  } catch {
    // Try secondary IP lookup
  }

  try {
    const res = await fetch("https://ipapi.co/json/", {
      signal: AbortSignal.timeout(4000),
    });
    if (res.ok) {
      const data = await res.json();
      if (
        typeof data?.latitude === "number" &&
        typeof data?.longitude === "number"
      ) {
        return {
          latitude: Number(data.latitude.toFixed(6)),
          longitude: Number(data.longitude.toFixed(6)),
          accuracy_m: null,
          city: data.city || null,
          state: data.region || null,
          country: data.country_name || null,
          source: "ip",
        };
      }
    }
  } catch {
    // Silent fallback
  }

  return null;
}

/**
 * Silently captures coordinates in the background without surfacing lat/lng UI.
 */
export async function detectSilentCoordinates(): Promise<SilentCoordsResult | null> {
  try {
    const pos = await getBrowserPosition(4000);
    return {
      latitude: Number(pos.coords.latitude.toFixed(6)),
      longitude: Number(pos.coords.longitude.toFixed(6)),
      accuracy_m: Math.round(pos.coords.accuracy),
      city: null,
      state: null,
      country: null,
      source: "gps",
    };
  } catch {
    return await fetchIpLocation();
  }
}

/**
 * Looks up City & State for a 6-digit Indian pincode.
 */
export async function lookupPincode(
  pincode: string,
): Promise<{ city: string; state: string } | null> {
  const clean = pincode.trim();
  if (!/^\d{6}$/.test(clean)) return null;

  try {
    const res = await fetch(
      `https://api.postalpincode.in/pincode/${encodeURIComponent(clean)}`,
      { signal: AbortSignal.timeout(3500) },
    );
    if (!res.ok) return null;
    const json = await res.json();
    const first = Array.isArray(json) ? json[0] : null;
    const office =
      first?.Status === "Success" && Array.isArray(first.PostOffice)
        ? first.PostOffice[0]
        : null;
    if (!office) return null;
    return {
      city: String(office.District || office.Block || "").trim(),
      state: String(office.State || "").trim(),
    };
  } catch {
    return null;
  }
}

/**
 * Silently resolves precise lat/lng from the entered address for backend analytics/scaling.
 */
export async function geocodeAddressSilently(params: {
  address: string;
  city: string;
  state: string;
  pincode: string;
}): Promise<{ latitude: number; longitude: number } | null> {
  const query = [params.address, params.city, params.state, params.pincode]
    .map((s) => s.trim())
    .filter(Boolean)
    .join(", ");

  if (!query) return null;

  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(query)}`,
      { signal: AbortSignal.timeout(2500) },
    );
    if (!res.ok) return null;
    const rows = await res.json();
    const first = Array.isArray(rows) ? rows[0] : null;
    const lat = Number(first?.lat);
    const lon = Number(first?.lon);
    if (Number.isFinite(lat) && Number.isFinite(lon)) {
      return {
        latitude: Number(lat.toFixed(6)),
        longitude: Number(lon.toFixed(6)),
      };
    }
  } catch {
    // Ignore timeout/network failure
  }
  return null;
}
