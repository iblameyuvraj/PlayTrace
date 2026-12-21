import { Columns3, LayoutGrid, List } from "lucide-react";
import { motion } from "framer-motion";

export type RecordingsViewMode = "grid" | "list" | "columns" | "gallery";

interface ViewSwitcherPillProps {
  value: RecordingsViewMode;
  onChange: (mode: RecordingsViewMode) => void;
}

function GalleryStripIcon({ className = "" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <rect x="3" y="4" width="18" height="11" rx="2.2" />
      <rect x="3.5" y="18.2" width="2" height="2" rx="0.4" fill="currentColor" stroke="none" />
      <rect x="7.2" y="18.2" width="2" height="2" rx="0.4" fill="currentColor" stroke="none" />
      <rect x="11" y="18.2" width="2" height="2" rx="0.4" fill="currentColor" stroke="none" />
      <rect x="14.8" y="18.2" width="2" height="2" rx="0.4" fill="currentColor" stroke="none" />
      <rect x="18.5" y="18.2" width="2" height="2" rx="0.4" fill="currentColor" stroke="none" />
    </svg>
  );
}

const ITEMS: {
  id: RecordingsViewMode;
  label: string;
  dividerBefore?: boolean;
  icon: (className: string) => React.ReactNode;
}[] = [
  {
    id: "grid",
    label: "Icon View",
    icon: (cls) => <LayoutGrid className={cls} strokeWidth={1.8} />,
  },
  {
    id: "list",
    label: "List View",
    icon: (cls) => <List className={cls} strokeWidth={1.8} />,
  },
  {
    id: "columns",
    label: "Column View",
    dividerBefore: true,
    icon: (cls) => <Columns3 className={cls} strokeWidth={1.8} />,
  },
  {
    id: "gallery",
    label: "Gallery View",
    dividerBefore: true,
    icon: (cls) => <GalleryStripIcon className={cls} />,
  },
];

export function ViewSwitcherPill({ value, onChange }: ViewSwitcherPillProps) {
  return (
    <div
      role="tablist"
      aria-label="View mode"
      className="inline-flex h-9 items-center rounded-full border border-white/[0.08] bg-[#222226]/90 p-1 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] backdrop-blur-md"
    >
      {ITEMS.map((item) => {
        const active = value === item.id;
        return (
          <div key={item.id} className="flex items-center">
            {item.dividerBefore ? (
              <span
                aria-hidden="true"
                className="mx-1 h-4 w-px bg-white/[0.14]"
              />
            ) : null}
            <button
              type="button"
              role="tab"
              aria-selected={active}
              title={item.label}
              aria-label={item.label}
              onClick={() => onChange(item.id)}
              className="relative flex h-7 w-10 items-center justify-center rounded-full transition-colors cursor-pointer"
            >
              {active ? (
                <motion.span
                  layoutId="recordings-view-pill"
                  transition={{ type: "spring", stiffness: 420, damping: 32 }}
                  className="absolute inset-0 rounded-full bg-white/[0.14] shadow-[inset_0_1px_0_rgba(255,255,255,0.18)]"
                />
              ) : null}
              <span
                className={`relative z-10 transition-colors ${
                  active ? "text-white" : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                {item.icon("size-[15px]")}
              </span>
            </button>
          </div>
        );
      })}
    </div>
  );
}
