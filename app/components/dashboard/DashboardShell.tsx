import { useState, type CSSProperties, type ReactNode } from "react";
import {
  Film,
  Home,
  Info,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
} from "lucide-react";

export type DashboardTab = "home" | "recordings" | "settings" | "about";

interface DashboardShellProps {
  activeTab: DashboardTab;
  onTabChange: (tab: DashboardTab) => void;
  cafeName: string;
  children: ReactNode;
}

const NAV_ITEMS: {
  id: DashboardTab;
  label: string;
  icon: typeof Home;
}[] = [
  { id: "home", label: "Home", icon: Home },
  { id: "recordings", label: "Previous Recordings", icon: Film },
  { id: "settings", label: "Settings", icon: Settings },
  { id: "about", label: "About", icon: Info },
];

export function DashboardShell({
  activeTab,
  onTabChange,
  cafeName,
  children,
}: DashboardShellProps) {
  const [collapsed, setCollapsed] = useState(false);

  return (
    <div className="flex min-h-screen w-full flex-col bg-[#080809] text-white">
      {/* Slim draggable window titlebar */}
      <header
        className="sticky top-0 z-40 flex h-9 w-full shrink-0 select-none items-center justify-between border-b border-white/[0.08] bg-[#080809]/95 px-4 backdrop-blur-md"
        style={{ WebkitAppRegion: "drag" } as CSSProperties}
      >
        <div className="flex items-center gap-2 pl-[68px]">
          <span className="inline-block size-1.5 rounded-full bg-[#FF6A00]" />
          <span className="font-mono text-[11px] font-medium tracking-wider text-zinc-400">
            PlayTrace
          </span>
        </div>

        <span className="font-mono text-[10.5px] text-zinc-500">
          {cafeName}
        </span>
      </header>

      <div className="flex flex-1 min-h-0">
        {/* Toggleable Collapsible Sidebar */}
        <aside
          className={`flex shrink-0 flex-col border-r border-white/[0.08] bg-[#0b0b0d] p-3 transition-[width] duration-200 ease-out ${
            collapsed ? "w-[72px]" : "w-60"
          }`}
        >
          {/* Top Sidebar: ONLY Logo + Collapse Toggle */}
          <div
            className={`mb-6 flex items-center pt-1 ${
              collapsed ? "justify-center" : "justify-between px-1.5"
            }`}
          >
            {!collapsed ? (
              <img
                src="./icon.ico"
                alt="PlayTrace Logo"
                draggable={false}
                className="h-9 w-9 object-contain"
              />
            ) : null}

            <button
              type="button"
              onClick={() => setCollapsed((c) => !c)}
              aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              className="grid size-8 shrink-0 place-items-center rounded-lg border border-white/10 bg-[#141418] text-zinc-400 transition hover:border-white/25 hover:text-white cursor-pointer"
            >
              {collapsed ? (
                <PanelLeftOpen className="size-4" />
              ) : (
                <PanelLeftClose className="size-4" />
              )}
            </button>
          </div>

          {/* Navigation Items */}
          <nav className="space-y-1.5">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onTabChange(item.id)}
                  title={collapsed ? item.label : undefined}
                  className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-[13px] font-medium transition cursor-pointer ${
                    collapsed ? "justify-center px-0" : ""
                  } ${
                    active
                      ? "bg-[#FF6A00]/15 text-white shadow-[inset_0_0_0_1px_rgba(255,106,0,0.35)]"
                      : "text-zinc-400 hover:bg-white/[0.04] hover:text-white"
                  }`}
                >
                  <Icon
                    className={`size-4 shrink-0 ${
                      active ? "text-[#FF6A00]" : "text-zinc-400"
                    }`}
                  />
                  {!collapsed ? (
                    <span className="truncate">{item.label}</span>
                  ) : null}
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Main Content Pane */}
        <main className="min-w-0 flex-1 overflow-y-auto bg-[#080809] p-6 sm:p-8">
          <div className="mx-auto w-full max-w-5xl">{children}</div>
        </main>
      </div>
    </div>
  );
}
