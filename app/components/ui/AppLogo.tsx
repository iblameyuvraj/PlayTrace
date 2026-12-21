import type { ReactNode } from "react";
import type { FolderIcon } from "@/components/ui/IconFolder";

interface BrandSpec {
  background: string;
  render: () => ReactNode;
}

const FALLBACK_GRADIENTS = [
  "linear-gradient(135deg,#ff6a00,#c2410c)",
  "linear-gradient(135deg,#2563eb,#1d4ed8)",
  "linear-gradient(135deg,#7c3aed,#5b21b6)",
  "linear-gradient(135deg,#059669,#047857)",
  "linear-gradient(135deg,#db2777,#9d174d)",
  "linear-gradient(135deg,#0891b2,#0e7490)",
];

function hashString(input: string): number {
  let h = 0;
  for (let i = 0; i < input.length; i++) {
    h = (h * 31 + input.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

function getInitials(name: string): string {
  const words = name
    .trim()
    .split(/[\s._-]+/)
    .filter(Boolean);
  if (words.length === 0) return "PT";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

/**
 * Crisp brand emblems for popular played games & apps when the OS icon
 * is unavailable locally (e.g., viewing Windows cafe logs on macOS).
 */
function getBrandSpec(name: string): BrandSpec {
  const key = name.toLowerCase().trim();

  if (key.includes("valorant")) {
    return {
      background: "linear-gradient(135deg,#19232f,#0b1118)",
      render: () => (
        <svg viewBox="0 0 24 24" className="h-[58%] w-[58%]" aria-hidden="true">
          <path
            fill="#FF4655"
            d="M3 5.5v6.4l6.2 7.6h4.2L3 5.5zm18 0-6.8 8.3h4.2L21 10.6V5.5z"
          />
        </svg>
      ),
    };
  }

  if (
    key.includes("counter-strike") ||
    key.includes("cs2") ||
    key.includes("csgo")
  ) {
    return {
      background: "linear-gradient(135deg,#e38712,#b85d00)",
      render: () => (
        <svg viewBox="0 0 24 24" className="h-[58%] w-[58%]" aria-hidden="true">
          <circle cx="12" cy="12" r="7.5" fill="none" stroke="#fff" strokeWidth="2" />
          <path
            stroke="#fff"
            strokeWidth="2"
            strokeLinecap="round"
            d="M12 2.5v4M12 17.5v4M2.5 12h4M17.5 12h4"
          />
          <circle cx="12" cy="12" r="2" fill="#fff" />
        </svg>
      ),
    };
  }

  if (key.includes("gta") || key.includes("grand theft auto")) {
    return {
      background: "linear-gradient(135deg,#15803d,#052e16)",
      render: () => (
        <svg viewBox="0 0 24 24" className="h-[58%] w-[58%]" aria-hidden="true">
          <path
            fill="#fff"
            d="M4.5 5h4.8l3 9.2L15.3 5h4.2l-5.3 14.5h-4.4L4.5 5z"
          />
        </svg>
      ),
    };
  }

  if (key.includes("minecraft")) {
    return {
      background: "linear-gradient(135deg,#3f8f29,#265c17)",
      render: () => (
        <svg viewBox="0 0 24 24" className="h-[56%] w-[56%]" aria-hidden="true">
          <rect x="4" y="4" width="16" height="16" rx="2" fill="#4cc238" />
          <rect x="7" y="8" width="3.5" height="3.5" fill="#111" />
          <rect x="13.5" y="8" width="3.5" height="3.5" fill="#111" />
          <rect x="10" y="11.5" width="4" height="3.5" fill="#111" />
          <rect x="8.5" y="13.5" width="2" height="4" fill="#111" />
          <rect x="13.5" y="13.5" width="2" height="4" fill="#111" />
        </svg>
      ),
    };
  }

  if (key.includes("roblox")) {
    return {
      background: "linear-gradient(135deg,#23262f,#0f1014)",
      render: () => (
        <svg viewBox="0 0 24 24" className="h-[56%] w-[56%]" aria-hidden="true">
          <path
            fill="#fff"
            transform="rotate(14 12 12)"
            d="M5 5h14v14H5V5zm5.2 5.2v3.6h3.6v-3.6h-3.6z"
            fillRule="evenodd"
          />
        </svg>
      ),
    };
  }

  if (key.includes("fortnite")) {
    return {
      background: "linear-gradient(135deg,#1d4ed8,#0ea5e9)",
      render: () => (
        <svg viewBox="0 0 24 24" className="h-[56%] w-[56%]" aria-hidden="true">
          <path
            fill="#fff"
            d="M7 4h10.5l-.8 3.6H11.5v3.2h4.4l-.6 3.5h-3.8V20H7V4z"
          />
        </svg>
      ),
    };
  }

  if (key.includes("pubg") || key.includes("bgmi")) {
    return {
      background: "linear-gradient(135deg,#f59e0b,#92400e)",
      render: () => (
        <svg viewBox="0 0 24 24" className="h-[56%] w-[56%]" aria-hidden="true">
          <path
            fill="#111"
            d="M6 10.5A6 6 0 0 1 18 10.5V15H6v-4.5zm1.5 6h9V19h-9v-2.5z"
          />
          <rect x="8.5" y="10" width="7" height="2.4" rx="1" fill="#fef3c7" />
        </svg>
      ),
    };
  }

  if (key.includes("league of legends") || key === "lol") {
    return {
      background: "linear-gradient(135deg,#0f2942,#071422)",
      render: () => (
        <svg viewBox="0 0 24 24" className="h-[58%] w-[58%]" aria-hidden="true">
          <path
            fill="#C89B3C"
            d="M7.5 4.5h4.2v11.3H17v3.7H7.5V4.5z"
          />
        </svg>
      ),
    };
  }

  if (key.includes("dota")) {
    return {
      background: "linear-gradient(135deg,#b91c1c,#450a0a)",
      render: () => (
        <svg viewBox="0 0 24 24" className="h-[56%] w-[56%]" aria-hidden="true">
          <rect x="4.5" y="4.5" width="15" height="15" rx="2" fill="#dc2626" />
          <path stroke="#fff" strokeWidth="2.5" strokeLinecap="round" d="M7.5 16.5 16.5 7.5" />
          <circle cx="8" cy="8" r="1.4" fill="#fff" />
          <circle cx="16" cy="16" r="1.4" fill="#fff" />
        </svg>
      ),
    };
  }

  if (key.includes("apex")) {
    return {
      background: "linear-gradient(135deg,#da292a,#7f1d1d)",
      render: () => (
        <svg viewBox="0 0 24 24" className="h-[58%] w-[58%]" aria-hidden="true">
          <path
            fill="#fff"
            d="M12 4 4.5 19.5h3.8l3.7-7.8 3.7 7.8h3.8L12 4z"
          />
        </svg>
      ),
    };
  }

  if (key.includes("steam")) {
    return {
      background: "linear-gradient(135deg,#1b2838,#124a78)",
      render: () => (
        <svg viewBox="0 0 24 24" className="h-[58%] w-[58%]" aria-hidden="true">
          <circle cx="15" cy="9" r="3.5" fill="none" stroke="#fff" strokeWidth="2" />
          <circle cx="8" cy="16" r="2.6" fill="#fff" />
          <path stroke="#fff" strokeWidth="2.2" strokeLinecap="round" d="M9.8 14.2 13 11" />
        </svg>
      ),
    };
  }

  if (key.includes("discord")) {
    return {
      background: "linear-gradient(135deg,#5865F2,#404EED)",
      render: () => (
        <svg viewBox="0 0 24 24" className="h-[56%] w-[56%]" aria-hidden="true">
          <path
            fill="#fff"
            d="M18.6 6.4A13.5 13.5 0 0 0 15.2 5l-.4.9a12 12 0 0 0-5.6 0L8.8 5a13.5 13.5 0 0 0-3.4 1.4C3.3 9.7 2.7 12.9 3 16a13.7 13.7 0 0 0 4.2 2.1l.9-1.4a8.8 8.8 0 0 1-1.4-.7l.3-.3a9.7 9.7 0 0 0 8 0l.3.3c-.4.3-.9.5-1.4.7l.9 1.4A13.7 13.7 0 0 0 21 16c.3-3.4-.5-6.6-2.4-9.6zM9.4 13.7c-.8 0-1.5-.8-1.5-1.7s.7-1.7 1.5-1.7c.9 0 1.5.8 1.5 1.7s-.6 1.7-1.5 1.7zm5.2 0c-.8 0-1.5-.8-1.5-1.7s.7-1.7 1.5-1.7c.9 0 1.5.8 1.5 1.7s-.6 1.7-1.5 1.7z"
          />
        </svg>
      ),
    };
  }

  // Deterministic crisp app monogram for any other app/game
  const gradient = FALLBACK_GRADIENTS[hashString(key) % FALLBACK_GRADIENTS.length];
  const initials = getInitials(name);
  return {
    background: gradient,
    render: () => (
      <span className="select-none font-semibold tracking-tight text-white text-[13px]">
        {initials}
      </span>
    ),
  };
}

export function toFolderIcon(name: string, src?: string | null): FolderIcon {
  if (src) {
    return { label: name, src };
  }
  const spec = getBrandSpec(name);
  return {
    label: name,
    background: spec.background,
    node: spec.render(),
  };
}

interface AppLogoProps {
  name: string;
  src?: string | null;
  className?: string;
  imgClassName?: string;
}

export function AppLogo({
  name,
  src,
  className = "size-9 rounded-xl",
  imgClassName = "h-full w-full object-contain p-1",
}: AppLogoProps) {
  if (src) {
    return (
      <div
        className={`flex shrink-0 items-center justify-center overflow-hidden border border-white/12 bg-[#14141a] ${className}`}
      >
        <img src={src} alt={name} draggable={false} className={imgClassName} />
      </div>
    );
  }

  const spec = getBrandSpec(name);
  return (
    <div
      className={`flex shrink-0 items-center justify-center overflow-hidden border border-white/15 shadow-sm ${className}`}
      style={{ background: spec.background }}
    >
      {spec.render()}
    </div>
  );
}
