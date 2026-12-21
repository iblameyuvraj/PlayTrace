import { useEffect, useRef, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { Loader2 } from "lucide-react";
import LoginPage from "@/auth/login/page";
import { AppSelector } from "@/components/apps/AppSelector";
import { AboutPage } from "@/components/dashboard/AboutPage";
import {
  DashboardShell,
  type DashboardTab,
} from "@/components/dashboard/DashboardShell";
import { HomePage } from "@/components/dashboard/HomePage";
import { RecordingsPage } from "@/components/dashboard/RecordingsPage";
import { SettingsPage } from "@/components/dashboard/SettingsPage";
import { PlayTracePreloader } from "@/components/loading/PlayTracePreloader";
import { ProfileOnboarding } from "@/components/profile/ProfileOnboarding";
import { supabase } from "@/components/supabase/client";
import { getProfile, type ProfileRecord } from "@/components/supabase/profiles";

export function App() {
  const [showPreloader, setShowPreloader] = useState(true);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<ProfileRecord | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [editingApps, setEditingApps] = useState(false);
  const [activeTab, setActiveTab] = useState<DashboardTab>("home");
  const loadedUserIdRef = useRef<string | null>(null);

  const loadProfile = async (userId: string) => {
    if (loadedUserIdRef.current === userId) return;
    loadedUserIdRef.current = userId;
    setProfileLoading(true);
    const record = await getProfile(userId);
    setProfile(record);
    setProfileLoading(false);
  };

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

  const renderAuthenticatedView = () => {
    if (!session) return null;

    if (profileLoading) {
      return (
        <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-black text-white">
          <Loader2 className="size-5 animate-spin text-[#FF6A00]" />
          <p className="font-mono text-xs tracking-widest uppercase text-zinc-400">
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
          }}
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
            setEditingApps(false);
            setActiveTab("home");
            setShowPreloader(true);
          }}
        />
      );
    }

    return (
      <DashboardShell
        activeTab={activeTab}
        onTabChange={setActiveTab}
        cafeName={profile.cyber_cafe_name}
      >
        {activeTab === "home" ? (
          <HomePage
            profile={profile}
            onManageGames={() => setEditingApps(true)}
          />
        ) : activeTab === "recordings" ? (
          <RecordingsPage profile={profile} />
        ) : activeTab === "settings" ? (
          <SettingsPage onManageGames={() => setEditingApps(true)} />
        ) : (
          <AboutPage profile={profile} />
        )}
      </DashboardShell>
    );
  };

  return (
    <div className="min-h-screen bg-black">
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
