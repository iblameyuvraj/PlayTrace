import { useEffect, useRef, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { Loader2 } from "lucide-react";
import LoginPage from "@/auth/login/page";
import { AppSelector } from "@/components/apps/AppSelector";
import { PinLockScreen } from "@/components/auth/PinLockScreen";
import { AboutPage } from "@/components/dashboard/AboutPage";
import {
  DashboardShell,
  type DashboardTab,
} from "@/components/dashboard/DashboardShell";
import { HomePage } from "@/components/dashboard/HomePage";
import { RecordingsPage } from "@/components/dashboard/RecordingsPage";
import {
  SettingsPage,
  type ThemePreference,
} from "@/components/dashboard/SettingsPage";
import { StaffStatusView } from "@/components/dashboard/StaffStatusView";
import { PlayTracePreloader } from "@/components/loading/PlayTracePreloader";
import { ProfileOnboarding } from "@/components/profile/ProfileOnboarding";
import { supabase } from "@/components/supabase/client";
import {
  getProfile,
  type PinRole,
  type ProfileRecord,
} from "@/components/supabase/profiles";
import {
  CUSTOM_THEME_STORAGE_KEY,
  THEME_STORAGE_KEY,
  applyAppTheme,
  customTokensFromTheme,
  getResolvedToneForTheme,
  getSavedActiveThemeId,
  getSavedCustomTheme,
  getSavedRecentColors,
  getSavedThemePreference,
  inferToneFromBg,
  recordRecentColor,
  saveActiveThemeId,
  saveCustomTheme,
  type ActiveThemeId,
  type CustomThemeTokens,
  type PredefinedThemeId,
} from "@/lib/appColor";
import { startSupabaseLogSync } from "@/lib/logsSync";

export function App() {
  const [showPreloader, setShowPreloader] = useState(true);
  const [dashboardLoading, setDashboardLoading] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<ProfileRecord | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [unlockRole, setUnlockRole] = useState<PinRole | null>(null);
  const [editingApps, setEditingApps] = useState(false);
  const [activeTab, setActiveTab] = useState<DashboardTab>("home");
  const [themePreference, setThemePreference] = useState<ThemePreference>(
    getSavedThemePreference,
  );
  const [activeThemeId, setActiveThemeId] = useState<ActiveThemeId>(
    getSavedActiveThemeId,
  );
  const [customTheme, setCustomTheme] = useState<CustomThemeTokens>(
    getSavedCustomTheme,
  );
  const [recentColors, setRecentColors] = useState<string[]>(
    getSavedRecentColors,
  );
  const [systemPrefersDark, setSystemPrefersDark] = useState<boolean>(() =>
    typeof window !== "undefined"
      ? window.matchMedia("(prefers-color-scheme: dark)").matches
      : true,
  );
  const loadedUserIdRef = useRef<string | null>(null);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = (e: MediaQueryListEvent) => setSystemPrefersDark(e.matches);
    setSystemPrefersDark(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  const resolvedTone = getResolvedToneForTheme(
    activeThemeId,
    themePreference,
    systemPrefersDark,
    customTheme,
  );

  useEffect(() => {
    applyAppTheme(
      activeThemeId,
      themePreference,
      systemPrefersDark,
      customTheme,
    );
  }, [activeThemeId, themePreference, systemPrefersDark, customTheme]);

  const handleSelectDefaultTheme = (next: ThemePreference) => {
    setThemePreference(next);
    setActiveThemeId("default");
    window.localStorage.setItem(THEME_STORAGE_KEY, next);
    saveActiveThemeId("default");
  };

  const handleSelectPredefinedTheme = (id: PredefinedThemeId) => {
    setActiveThemeId(id);
    saveActiveThemeId(id);
  };

  const handleSelectCustomTheme = () => {
    const hasSavedCustom =
      typeof window !== "undefined" &&
      Boolean(window.localStorage.getItem(CUSTOM_THEME_STORAGE_KEY));
    if (!hasSavedCustom) {
      const seeded = customTokensFromTheme(activeThemeId, resolvedTone);
      setCustomTheme(seeded);
      saveCustomTheme(seeded);
    }
    setActiveThemeId("custom");
    saveActiveThemeId("custom");
  };

  const handleUpdateCustomToken = (
    key: keyof CustomThemeTokens,
    value: string,
    commit = false,
  ) => {
    setCustomTheme((prev) => {
      const next = { ...prev, [key]: value };
      saveCustomTheme(next);
      return next;
    });
    if (commit && value) {
      setRecentColors((prev) => recordRecentColor(value, prev));
    }
  };

  const handleResetCustomTheme = () => {
    const seeded = customTokensFromTheme("default", resolvedTone);
    setCustomTheme(seeded);
    saveCustomTheme(seeded);
  };

  const handleAutoContrastCustomTheme = () => {
    setCustomTheme((prev) => {
      const tone = inferToneFromBg(prev.bg);
      const next: CustomThemeTokens = {
        ...prev,
        textPrimary: tone === "dark" ? "#F4F4F6" : "#0F172A",
        textMuted: tone === "dark" ? "#94A3B8" : "#64748B",
        border: tone === "dark" ? "#334155" : "#CBD5E1",
      };
      saveCustomTheme(next);
      return next;
    });
  };

  const loadProfile = async (userId: string) => {
    if (loadedUserIdRef.current === userId) return;
    loadedUserIdRef.current = userId;
    setProfileLoading(true);
    const record = await getProfile(userId);
    setProfile(record);
    if (record?.selected_apps && window.electronAPI?.syncSelectedApps) {
      window.electronAPI.syncSelectedApps(record.selected_apps).catch(() => {});
    }
    setProfileLoading(false);
  };

  useEffect(() => {
    if (!window.electronAPI?.updateSettings) return;
    try {
      const raw = window.localStorage.getItem("playtrace_capture_settings");
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, unknown>;
        window.electronAPI
          .updateSettings({
            resolution: parsed.resolution === "720p" ? "720p" : "1080p",
            fps: Number(parsed.fps) === 30 ? 30 : 60,
            chunkMinutes: Number(parsed.chunkMinutes) === 10 ? 10 : 5,
            maxBufferGb: Number(parsed.maxBufferGb) || 30,
            pauseUploadsWhileGaming:
              typeof parsed.pauseUploadsWhileGaming === "boolean"
                ? parsed.pauseUploadsWhileGaming
                : typeof parsed.throttleWhileGaming === "boolean"
                  ? parsed.throttleWhileGaming
                  : true,
            allowSoftwareFallback: Boolean(parsed.allowSoftwareFallback),
          })
          .catch(() => {});
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    if (!supabase) return;

    supabase.auth.getSession().then(({ data }) => {
      const next = data.session ?? null;
      setSession(next);
      if (next?.user?.id) {
        loadProfile(next.user.id);
      }
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, nextSession) => {
      const nextUserId = nextSession?.user?.id ?? null;

      if (!nextUserId) {
        loadedUserIdRef.current = null;
        setSession(null);
        setProfile(null);
        setUnlockRole(null);
        setEditingApps(false);
        return;
      }

      setSession((prev) => {
        if (prev?.user?.id === nextUserId && event === "TOKEN_REFRESHED") {
          return prev;
        }
        if (
          prev?.user?.id === nextUserId &&
          loadedUserIdRef.current === nextUserId
        ) {
          return prev;
        }
        return nextSession;
      });

      if (loadedUserIdRef.current !== nextUserId) {
        loadProfile(nextUserId);
      }
    });

    return () => {
      subscription.unsubscribe();
    };
  }, []);

  // Stream Electron + renderer logs to Supabase `logs` table (errors prioritized directly into `error_logs`)
  useEffect(() => {
    if (!profile?.id) return;
    return startSupabaseLogSync(profile.id);
  }, [profile?.id]);

  // Auto-lock on window minimize or close-to-tray
  useEffect(() => {
    const unsub = window.electronAPI?.onLockRequested?.(() => {
      setUnlockRole(null);
    });
    return () => {
      unsub?.();
    };
  }, []);

  // Auto-lock after 5 minutes of UI inactivity while unlocked
  useEffect(() => {
    if (!unlockRole) return;
    const IDLE_LOCK_MS = 5 * 60 * 1000;
    let timerId = window.setTimeout(() => setUnlockRole(null), IDLE_LOCK_MS);
    let lastResetAt = Date.now();

    const bumpActivity = () => {
      const now = Date.now();
      if (now - lastResetAt < 1000) return;
      lastResetAt = now;
      window.clearTimeout(timerId);
      timerId = window.setTimeout(() => setUnlockRole(null), IDLE_LOCK_MS);
    };

    const events: (keyof WindowEventMap)[] = [
      "mousemove",
      "keydown",
      "mousedown",
      "touchstart",
      "wheel",
    ];
    for (const ev of events) {
      window.addEventListener(ev, bumpActivity, { passive: true });
    }

    return () => {
      window.clearTimeout(timerId);
      for (const ev of events) {
        window.removeEventListener(ev, bumpActivity);
      }
    };
  }, [unlockRole]);

  const renderAuthenticatedView = () => {
    if (!session) return null;

    if (profileLoading) {
      return (
        <div className="pt-themed-app flex min-h-screen flex-col items-center justify-center gap-3 bg-[var(--pt-bg)] text-[color:var(--pt-text)]">
          <Loader2 className="size-5 animate-spin text-[color:var(--pt-accent)]" />
          <p className="font-mono text-xs tracking-widest uppercase text-[color:var(--pt-text-muted)]">
            Loading Operator Profile...
          </p>
        </div>
      );
    }

    if (!profile || !profile.tos_accepted) {
      return (
        <ProfileOnboarding
          userId={session.user.id}
          userEmail={session.user.email ?? null}
          existingProfile={profile}
          onCompleted={(saved) => {
            setProfile(saved);
            setUnlockRole("master");
          }}
        />
      );
    }

    if (!unlockRole) {
      return (
        <PinLockScreen
          profile={profile}
          userEmail={session.user.email ?? null}
          onUnlocked={(role, updated) => {
            if (updated) setProfile(updated);
            setUnlockRole(role);
          }}
        />
      );
    }

    if (unlockRole === "user") {
      return (
        <StaffStatusView
          profile={profile}
          onLockApp={() => setUnlockRole(null)}
        />
      );
    }

    const selectedApps = profile.selected_apps ?? [];
    if (selectedApps.length === 0 || editingApps) {
      return (
        <AppSelector
          profile={profile}
          onSaved={(updated) => {
            setProfile(updated);
            if (window.electronAPI?.syncSelectedApps) {
              window.electronAPI
                .syncSelectedApps(updated.selected_apps ?? [])
                .catch(() => {});
            }
            setEditingApps(false);
            setActiveTab("home");
            setDashboardLoading(true);
            window.setTimeout(() => setDashboardLoading(false), 750);
          }}
        />
      );
    }

    if (dashboardLoading) {
      return (
        <div className="pt-themed-app flex min-h-screen flex-col items-center justify-center gap-3 bg-[var(--pt-bg)] text-[color:var(--pt-text)]">
          <Loader2 className="size-5 animate-spin text-[color:var(--pt-accent)]" />
          <p className="font-mono text-xs uppercase tracking-widest text-[color:var(--pt-text-muted)]">
            Loading Dashboard...
          </p>
        </div>
      );
    }

    return (
      <DashboardShell
        activeTab={activeTab}
        onTabChange={setActiveTab}
        cafeName={profile.cyber_cafe_name}
        onLockApp={() => setUnlockRole(null)}
      >
        {activeTab === "home" ? (
          <HomePage
            profile={profile}
            onManageGames={() => setEditingApps(true)}
          />
        ) : activeTab === "recordings" ? (
          <RecordingsPage profile={profile} themeTone={resolvedTone} />
        ) : activeTab === "settings" ? (
          <SettingsPage
            onManageGames={() => setEditingApps(true)}
            activeThemeId={activeThemeId}
            themePreference={themePreference}
            resolvedTone={resolvedTone}
            customTheme={customTheme}
            recentColors={recentColors}
            onSelectDefaultTheme={handleSelectDefaultTheme}
            onSelectPredefinedTheme={handleSelectPredefinedTheme}
            onSelectCustomTheme={handleSelectCustomTheme}
            onUpdateCustomToken={handleUpdateCustomToken}
            onResetCustomTheme={handleResetCustomTheme}
            onAutoContrastCustomTheme={handleAutoContrastCustomTheme}
          />
        ) : (
          <AboutPage profile={profile} />
        )}
      </DashboardShell>
    );
  };

  return (
    <div className="min-h-screen bg-[var(--pt-bg)]">
      {showPreloader ? (
        <PlayTracePreloader onDone={() => setShowPreloader(false)} />
      ) : session ? (
        renderAuthenticatedView()
      ) : (
        <LoginPage />
      )}
    </div>
  );
}

export default App;
