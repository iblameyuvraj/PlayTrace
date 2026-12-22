export type ThemePreference = "system" | "light" | "dark";
export type ResolvedTone = "dark" | "light";

export interface ThemeTokens {
  bg: string;
  surface: string;
  border: string;
  textPrimary: string;
  textMuted: string;
  primary: string;
  primaryHover: string;
  success: string;
  warning: string;
  danger: string;
  info: string;
}

export type CustomThemeTokens = Pick<
  ThemeTokens,
  "bg" | "surface" | "border" | "textPrimary" | "textMuted" | "primary"
>;

export interface PredefinedTheme {
  id: PredefinedThemeId;
  number: number;
  name: string;
  tagline: string;
  tone: ResolvedTone;
  tokens: ThemeTokens;
}

export const THEME_STORAGE_KEY = "playtrace_theme";
export const ACTIVE_THEME_ID_KEY = "playtrace_active_theme_id";
export const CUSTOM_THEME_STORAGE_KEY = "playtrace_custom_theme";
export const RECENT_COLORS_STORAGE_KEY = "playtrace_recent_colors";

export const DEFAULT_DARK_ACCENT = "#ff6a00";
export const DEFAULT_LIGHT_ACCENT = "#ea580c";

const MAX_RECENT_COLORS = 8;

const presets = [
  {
    id: "claude",
    number: 1,
    name: "Claude",
    tagline: "Warm paper & terracotta",
    tone: "light",
    tokens: {
      bg: "#F5F4ED",
      surface: "#FFFEFA",
      border: "#D9D6CA",
      textPrimary: "#292820",
      textMuted: "#686459",
      primary: "#A84930",
      primaryHover: "#8C3925",
      success: "#467044",
      warning: "#895B13",
      danger: "#AD3540",
      info: "#396C86",
    },
  },
  {
    id: "pinterest",
    number: 2,
    name: "Pinterest",
    tagline: "Gallery white & pin red",
    tone: "light",
    tokens: {
      bg: "#FAF9F7",
      surface: "#FFFFFF",
      border: "#DEDAD7",
      textPrimary: "#211D1D",
      textMuted: "#696160",
      primary: "#CC0023",
      primaryHover: "#A5001C",
      success: "#26734F",
      warning: "#91600A",
      danger: "#A33046",
      info: "#32669A",
    },
  },
  {
    id: "x",
    number: 3,
    name: "X",
    tagline: "True black & timeline blue",
    tone: "dark",
    tokens: {
      bg: "#000000",
      surface: "#101214",
      border: "#303438",
      textPrimary: "#E7E9EA",
      textMuted: "#939CA4",
      primary: "#1D9BF0",
      primaryHover: "#52B1F5",
      success: "#39C991",
      warning: "#F3BD52",
      danger: "#FF7088",
      info: "#79BFFF",
    },
  },
  {
    id: "linear",
    number: 4,
    name: "Linear",
    tagline: "Soft black & iris",
    tone: "dark",
    tokens: {
      bg: "#0F1014",
      surface: "#191A20",
      border: "#32343F",
      textPrimary: "#F1F1F4",
      textMuted: "#A2A4B3",
      primary: "#9694FF",
      primaryHover: "#AEACFF",
      success: "#71D4A4",
      warning: "#E8BF73",
      danger: "#F48B97",
      info: "#83B7FA",
    },
  },
  {
    id: "notion",
    number: 5,
    name: "Notion",
    tagline: "Notebook ivory & ink",
    tone: "light",
    tokens: {
      bg: "#F7F7F4",
      surface: "#FFFFFF",
      border: "#DEDED8",
      textPrimary: "#302F2B",
      textMuted: "#686762",
      primary: "#37352F",
      primaryHover: "#201F1B",
      success: "#397454",
      warning: "#8A611B",
      danger: "#AB4039",
      info: "#326D98",
    },
  },
  {
    id: "spotify",
    number: 6,
    name: "Spotify",
    tagline: "Studio charcoal & vivid green",
    tone: "dark",
    tokens: {
      bg: "#121212",
      surface: "#1E1E1E",
      border: "#393939",
      textPrimary: "#F7F7F7",
      textMuted: "#B3B3B3",
      primary: "#1ED760",
      primaryHover: "#48E47E",
      success: "#74D9AC",
      warning: "#F2C66D",
      danger: "#FF8795",
      info: "#85BAFF",
    },
  },
  {
    id: "stripe",
    number: 7,
    name: "Stripe",
    tagline: "Cloud blue & payments indigo",
    tone: "light",
    tokens: {
      bg: "#F5F8FC",
      surface: "#FFFFFF",
      border: "#D8E2ED",
      textPrimary: "#102A43",
      textMuted: "#53677B",
      primary: "#5448D9",
      primaryHover: "#4336BB",
      success: "#167353",
      warning: "#8E600F",
      danger: "#B53650",
      info: "#196B9A",
    },
  },
  {
    id: "figma",
    number: 8,
    name: "Figma",
    tagline: "Design canvas & electric violet",
    tone: "dark",
    tokens: {
      bg: "#202020",
      surface: "#2C2C2C",
      border: "#454545",
      textPrimary: "#F5F5F5",
      textMuted: "#B8B8B8",
      primary: "#C49AFF",
      primaryHover: "#D5B6FF",
      success: "#65DEB3",
      warning: "#FFD16B",
      danger: "#FF988B",
      info: "#80C8FF",
    },
  },
  {
    id: "slack",
    number: 9,
    name: "Slack",
    tagline: "Deep aubergine & mint",
    tone: "dark",
    tokens: {
      bg: "#241126",
      surface: "#351A38",
      border: "#57355B",
      textPrimary: "#FFF6FF",
      textMuted: "#CAB4CC",
      primary: "#62D5B0",
      primaryHover: "#86E3C5",
      success: "#83D98B",
      warning: "#F4C45D",
      danger: "#FF90AB",
      info: "#84CAF2",
    },
  },
  {
    id: "airbnb",
    number: 10,
    name: "Airbnb",
    tagline: "Porcelain & raspberry coral",
    tone: "light",
    tokens: {
      bg: "#FBF8F6",
      surface: "#FFFFFF",
      border: "#E3DCD8",
      textPrimary: "#292424",
      textMuted: "#706461",
      primary: "#C52750",
      primaryHover: "#A71F42",
      success: "#267451",
      warning: "#906016",
      danger: "#AD3930",
      info: "#306E91",
    },
  },
] as const satisfies readonly {
  id: string;
  number: number;
  name: string;
  tagline: string;
  tone: ResolvedTone;
  tokens: ThemeTokens;
}[];

export type PredefinedThemeId = (typeof presets)[number]["id"];
export type ActiveThemeId = "default" | PredefinedThemeId | "custom";

export const PREDEFINED_THEMES: readonly PredefinedTheme[] = presets;

export const DEFAULT_CUSTOM_DARK: CustomThemeTokens = {
  bg: "#080809",
  surface: "#0d0d11",
  border: "#27272a",
  textPrimary: "#f4f4f6",
  textMuted: "#9ca3af",
  primary: DEFAULT_DARK_ACCENT,
};

export const DEFAULT_CUSTOM_LIGHT: CustomThemeTokens = {
  bg: "#f5f4f0",
  surface: "#ffffff",
  border: "#dedad3",
  textPrimary: "#18181b",
  textMuted: "#64646d",
  primary: DEFAULT_LIGHT_ACCENT,
};

export interface ParsedRgbaColor {
  r: number;
  g: number;
  b: number;
  a: number;
  hex6: string;
  css: string;
}

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

const hex2 = (value: number): string =>
  Math.round(clamp(value, 0, 255)).toString(16).padStart(2, "0");

function makeColor(
  red: number,
  green: number,
  blue: number,
  alpha: number,
): ParsedRgbaColor {
  const r = Math.round(clamp(red, 0, 255));
  const g = Math.round(clamp(green, 0, 255));
  const b = Math.round(clamp(blue, 0, 255));
  const a = clamp(alpha, 0, 1);
  const hex6 = `#${hex2(r)}${hex2(g)}${hex2(b)}`;
  const alphaHex = hex2(a * 255);

  return {
    r,
    g,
    b,
    a,
    hex6,
    css: alphaHex === "ff" ? hex6 : `${hex6}${alphaHex}`,
  };
}

const COLOR_COMPONENT = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)%?$/;

function parseComponent(value: string, scale: number): number {
  if (!COLOR_COMPONENT.test(value)) return NaN;
  const number = Number.parseFloat(value);
  return value.endsWith("%") ? (number / 100) * scale : number;
}

export function parseRgbaColor(
  input: string | null | undefined,
): ParsedRgbaColor | null {
  if (typeof input !== "string") return null;
  const value = input.trim().toLowerCase();

  const hex = /^#([\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/.exec(value);
  if (hex) {
    const digits =
      hex[1].length <= 4
        ? Array.from(hex[1], (digit) => digit + digit).join("")
        : hex[1];

    return makeColor(
      Number.parseInt(digits.slice(0, 2), 16),
      Number.parseInt(digits.slice(2, 4), 16),
      Number.parseInt(digits.slice(4, 6), 16),
      digits.length === 8 ? Number.parseInt(digits.slice(6), 16) / 255 : 1,
    );
  }

  const rgb = /^rgba?\(([^()]*)\)$/.exec(value);
  if (!rgb) return null;

  const body = rgb[1].trim();
  let channels: string[];
  let alpha: string | undefined;

  if (body.includes(",")) {
    channels = body.split(",").map((part) => part.trim());
    if (channels.length === 4) alpha = channels.pop();
  } else {
    const parts = body.split("/");
    if (parts.length > 2) return null;
    channels = parts[0].trim().split(/\s+/);
    alpha = parts[1]?.trim();
  }

  if (channels.length !== 3) return null;

  const [r, g, b] = channels.map((part) => parseComponent(part, 255));
  const a = alpha === undefined ? 1 : parseComponent(alpha, 1);

  return [r, g, b, a].every(Number.isFinite) ? makeColor(r, g, b, a) : null;
}

function mixColors(colorA: string, colorB: string, weightB: number): string {
  const a = parseRgbaColor(colorA);
  const b = parseRgbaColor(colorB);

  if (!a || !b) return a?.hex6 ?? b?.hex6 ?? "#000000";

  const weight = clamp(weightB, 0, 1);
  const blend = (first: number, second: number) =>
    hex2(first + (second - first) * weight);

  return `#${blend(a.r, b.r)}${blend(a.g, b.g)}${blend(a.b, b.b)}`;
}

export function getLuminance(color: string): number {
  const parsed = parseRgbaColor(color);
  if (!parsed) return 0;
  return 0.2126 * parsed.r + 0.7152 * parsed.g + 0.0722 * parsed.b;
}

export function inferToneFromBg(bg: string): ResolvedTone {
  return getLuminance(bg) > 135 ? "light" : "dark";
}

function relativeLuminance(r: number, g: number, b: number): number {
  const linear = (channel: number) => {
    const s = channel / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };

  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

export function computeAccentForeground(
  color: string,
  surfaceBg: string,
): "#09090b" | "#ffffff" {
  const accent = parseRgbaColor(color);
  if (!accent) return "#ffffff";

  const surface = parseRgbaColor(surfaceBg) ?? { r: 17, g: 17, b: 21 };
  const composite = (front: number, back: number) =>
    front * accent.a + back * (1 - accent.a);

  const luminance = relativeLuminance(
    composite(accent.r, surface.r),
    composite(accent.g, surface.g),
    composite(accent.b, surface.b),
  );

  const dark = relativeLuminance(9, 9, 11);
  const darkContrast =
    (Math.max(luminance, dark) + 0.05) / (Math.min(luminance, dark) + 0.05);
  const whiteContrast = 1.05 / (luminance + 0.05);

  return darkContrast >= whiteContrast ? "#09090b" : "#ffffff";
}

export function resolveTone(
  preference: ThemePreference,
  systemPrefersDark: boolean,
): ResolvedTone {
  if (preference !== "system") return preference;
  return systemPrefersDark ? "dark" : "light";
}

export function getPredefinedTheme(
  id: ActiveThemeId,
): PredefinedTheme | undefined {
  return PREDEFINED_THEMES.find((theme) => theme.id === id);
}

export function getResolvedToneForTheme(
  activeThemeId: ActiveThemeId,
  themePreference: ThemePreference,
  systemPrefersDark: boolean,
  customTheme: CustomThemeTokens,
): ResolvedTone {
  if (activeThemeId === "custom") return inferToneFromBg(customTheme.bg);

  return (
    getPredefinedTheme(activeThemeId)?.tone ??
    resolveTone(themePreference, systemPrefersDark)
  );
}

export function getEffectiveAccentCss(
  activeThemeId: ActiveThemeId,
  tone: ResolvedTone,
  customTheme: CustomThemeTokens,
): string {
  const fallback = tone === "dark" ? DEFAULT_DARK_ACCENT : DEFAULT_LIGHT_ACCENT;

  if (activeThemeId === "custom") {
    return parseRgbaColor(customTheme.primary)?.css ?? fallback;
  }

  return getPredefinedTheme(activeThemeId)?.tokens.primary ?? fallback;
}

function normalizeCustomTokens(
  custom: Partial<CustomThemeTokens>,
  fallback: CustomThemeTokens,
): CustomThemeTokens {
  const read = (key: keyof CustomThemeTokens) =>
    parseRgbaColor(custom[key])?.css ?? fallback[key];

  return {
    bg: read("bg"),
    surface: read("surface"),
    border: read("border"),
    textPrimary: read("textPrimary"),
    textMuted: read("textMuted"),
    primary: read("primary"),
  };
}

function expandCustomTokens(
  custom: CustomThemeTokens,
  tone: ResolvedTone,
): ThemeTokens {
  const dark = tone === "dark";
  const tokens = normalizeCustomTokens(
    custom,
    dark ? DEFAULT_CUSTOM_DARK : DEFAULT_CUSTOM_LIGHT,
  );

  return {
    ...tokens,
    primaryHover: mixColors(tokens.primary, "#000000", dark ? 0.12 : 0.14),
    success: dark ? "#4ADE80" : "#15803D",
    warning: dark ? "#FBBF24" : "#B45309",
    danger: dark ? "#F87171" : "#DC2626",
    info: dark ? "#38BDF8" : "#0369A1",
  };
}

function getThemeCssVariables(tokens: ThemeTokens, tone: ResolvedTone) {
  const dark = tone === "dark";
  const accent = parseRgbaColor(tokens.primary);
  const softAlpha = dark ? 0.16 : 0.12;
  const borderStrong = mixColors(
    tokens.border,
    tokens.textPrimary,
    dark ? 0.18 : 0.16,
  );

  let panel = mixColors(tokens.surface, tokens.border, 0.35);
  if (dark) {
    panel =
      tokens.bg.toLowerCase() === tokens.surface.toLowerCase()
        ? mixColors(tokens.surface, "#000000", 0.18)
        : mixColors(tokens.bg, tokens.surface, 0.45);
  }

  return {
    "--theme-bg": tokens.bg,
    "--theme-surface": tokens.surface,
    "--theme-surface-active": mixColors(
      tokens.surface,
      dark ? "#FFFFFF" : tokens.textPrimary,
      dark ? 0.08 : 0.06,
    ),
    "--theme-panel": panel,
    "--theme-border": tokens.border,
    "--theme-border-strong": borderStrong,
    "--theme-text-primary": tokens.textPrimary,
    "--theme-text-medium": mixColors(tokens.textPrimary, tokens.textMuted, 0.35),
    "--theme-text-muted": tokens.textMuted,
    "--theme-text-soft": mixColors(tokens.textMuted, tokens.bg, 0.22),
    "--theme-text-faint": mixColors(tokens.textMuted, tokens.bg, 0.65),
    "--theme-primary": tokens.primary,
    "--theme-primary-hover": tokens.primaryHover,
    "--theme-primary-soft": accent
      ? `rgba(${accent.r}, ${accent.g}, ${accent.b}, ${softAlpha * accent.a})`
      : "rgba(255, 106, 0, 0.15)",
    "--theme-primary-fg": computeAccentForeground(tokens.primary, tokens.surface),
    "--theme-success": tokens.success,
    "--theme-warning": tokens.warning,
    "--theme-danger": tokens.danger,
    "--theme-info": tokens.info,
    "--theme-picker-card": dark
      ? mixColors(tokens.surface, "#FFFFFF", 0.05)
      : tokens.surface,
    "--theme-picker-muted": mixColors(
      tokens.surface,
      dark ? "#FFFFFF" : tokens.textPrimary,
      dark ? 0.12 : 0.08,
    ),
    "--theme-picker-shadow": dark
      ? `0 0 0 1px ${borderStrong}, 0 22px 48px -12px rgba(0, 0, 0, 0.78)`
      : `0 0 0 1px ${borderStrong}, 0 20px 44px -12px rgba(15, 23, 42, 0.18)`,
  };
}

const THEME_CSS_KEYS = Object.keys(
  getThemeCssVariables(presets[0].tokens, presets[0].tone),
);

export function applyAppTheme(
  activeThemeId: ActiveThemeId,
  themePreference: ThemePreference,
  systemPrefersDark: boolean,
  customTheme: CustomThemeTokens,
): ResolvedTone {
  const tone = getResolvedToneForTheme(
    activeThemeId,
    themePreference,
    systemPrefersDark,
    customTheme,
  );

  if (typeof document === "undefined") return tone;

  const root = document.documentElement;
  root.setAttribute("data-theme", activeThemeId);
  root.setAttribute("data-tone", tone);
  root.style.colorScheme = tone;

  const tokens =
    activeThemeId === "custom"
      ? expandCustomTokens(customTheme, tone)
      : getPredefinedTheme(activeThemeId)?.tokens;

  if (!tokens) {
    for (const key of THEME_CSS_KEYS) root.style.removeProperty(key);
    return tone;
  }

  const variables = getThemeCssVariables(tokens, tone);
  for (const [key, value] of Object.entries(variables)) {
    root.style.setProperty(key, value);
  }

  return tone;
}

export function customTokensFromTheme(
  activeThemeId: ActiveThemeId,
  tone: ResolvedTone,
): CustomThemeTokens {
  const preset = getPredefinedTheme(activeThemeId);

  if (!preset) {
    return { ...(tone === "dark" ? DEFAULT_CUSTOM_DARK : DEFAULT_CUSTOM_LIGHT) };
  }

  const { bg, surface, border, textPrimary, textMuted, primary } = preset.tokens;
  return { bg, surface, border, textPrimary, textMuted, primary };
}

function readStorage(key: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // ignore storage quota errors
  }
}

export function getSavedThemePreference(): ThemePreference {
  const value = readStorage(THEME_STORAGE_KEY);
  return value === "light" || value === "dark" ? value : "dark";
}

export function getSavedActiveThemeId(): ActiveThemeId {
  const value = readStorage(ACTIVE_THEME_ID_KEY);
  if (value === "custom") return "custom";
  return PREDEFINED_THEMES.find((theme) => theme.id === value)?.id ?? "default";
}

export function saveActiveThemeId(id: ActiveThemeId): void {
  writeStorage(ACTIVE_THEME_ID_KEY, id);
}

export function getSavedCustomTheme(): CustomThemeTokens {
  const raw = readStorage(CUSTOM_THEME_STORAGE_KEY);
  if (raw) {
    try {
      const stored = JSON.parse(raw);
      if (stored && typeof stored === "object" && !Array.isArray(stored)) {
        const fallback =
          inferToneFromBg(stored.bg) === "light"
            ? DEFAULT_CUSTOM_LIGHT
            : DEFAULT_CUSTOM_DARK;
        return normalizeCustomTokens(stored, fallback);
      }
    } catch {
      // ignore invalid JSON
    }
  }

  return { ...DEFAULT_CUSTOM_DARK };
}

export function saveCustomTheme(tokens: CustomThemeTokens): void {
  writeStorage(CUSTOM_THEME_STORAGE_KEY, JSON.stringify(tokens));
}

function normalizeRecentColors(colors: readonly unknown[]): string[] {
  const result = new Set<string>();

  for (const color of colors) {
    if (typeof color !== "string") continue;
    const hex = parseRgbaColor(color)?.hex6;
    if (hex) result.add(hex);
    if (result.size === MAX_RECENT_COLORS) break;
  }

  return Array.from(result);
}

export function getSavedRecentColors(): string[] {
  const raw = readStorage(RECENT_COLORS_STORAGE_KEY);
  if (!raw) return [];

  try {
    const stored = JSON.parse(raw);
    return Array.isArray(stored) ? normalizeRecentColors(stored) : [];
  } catch {
    return [];
  }
}

export function recordRecentColor(color: string, prev: string[]): string[] {
  const hex = parseRgbaColor(color)?.hex6;
  if (!hex) return prev;

  const next = normalizeRecentColors([hex, ...prev]);
  writeStorage(RECENT_COLORS_STORAGE_KEY, JSON.stringify(next));
  return next;
}
