import { useState } from "react";
import { Check, Copy, Mail } from "lucide-react";
import type { ProfileRecord } from "@/components/supabase/profiles";

interface AboutPageProps {
  profile: ProfileRecord;
}

export function AboutPage({ profile }: AboutPageProps) {
  const [copied, setCopied] = useState<"email" | "wp" | null>(null);

  const handleCopy = async (key: "email" | "wp", value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(key);
      window.setTimeout(() => {
        setCopied((prev) => (prev === key ? null : prev));
      }, 1500);
    } catch {
      // ignore
    }
  };

  return (
    <div className="space-y-6">
      <div className="border-b border-white/[0.08] pb-5">
        <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-[#FF6A00]">
          Application Info
        </p>
        <h1 className="mt-1.5 text-2xl font-semibold tracking-tight text-white">
          About PlayTrace
        </h1>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="rounded-2xl border border-white/[0.08] bg-[#0d0d11] p-6">
          <div className="flex items-center gap-3.5">
            <img
              src="./icon.ico"
              alt="PlayTrace"
              draggable={false}
              className="h-12 w-12 object-contain"
            />
            <div>
              <h2 className="text-base font-semibold text-white">
                PlayTrace Desktop Agent
              </h2>
              <p className="font-mono text-xs text-zinc-400">
                Version v{__APP_VERSION__} • {profile.system_info?.os_type} (
                {profile.system_info?.arch})
              </p>
            </div>
          </div>

          <p className="mt-4 text-xs leading-relaxed text-zinc-400">
            PlayTrace captures gameplay footage locally in reliable chunks with
            minimal CPU overhead and syncs tagged sessions for game center
            fleets.
          </p>

          <div className="mt-4 rounded-xl border border-white/[0.06] bg-[#131318] p-3 font-mono text-[11px] text-zinc-400 space-y-1">
            <div>
              Center:{" "}
              <span className="text-white">{profile.cyber_cafe_name}</span>
            </div>
            <div>
              ToS Accepted:{" "}
              <span className="text-white">
                {profile.tos_accepted_at
                  ? new Date(profile.tos_accepted_at).toLocaleString()
                  : "Verified"}
              </span>
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-white/[0.08] bg-[#0d0d11] p-6">
          <h2 className="text-base font-semibold text-white">
            Operator Support
          </h2>
          <p className="mt-1 text-xs text-zinc-400">
            Need help with setup, credentials, or fleet configuration? Contact
            support directly:
          </p>

          <div className="mt-4 space-y-2.5">
            <button
              type="button"
              onClick={() => handleCopy("email", "yuvrajjsoni17@gmail.com")}
              className="flex w-full items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#141419] px-3.5 py-2.5 text-left transition hover:border-white/25 cursor-pointer"
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-white text-black">
                  <Mail className="size-3.5" strokeWidth={2.1} />
                </span>
                <span className="truncate font-mono text-xs text-white">
                  yuvrajjsoni17@gmail.com
                </span>
              </div>
              {copied === "email" ? (
                <Check className="size-3.5 shrink-0 text-white" />
              ) : (
                <Copy className="size-3.5 shrink-0 text-zinc-500" />
              )}
            </button>

            <button
              type="button"
              onClick={() => handleCopy("wp", "+91 9252409710")}
              className="flex w-full items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#141419] px-3.5 py-2.5 text-left transition hover:border-white/25 cursor-pointer"
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-white text-black">
                  <WhatsAppMonochromeIcon className="size-3.5" />
                </span>
                <span className="truncate font-mono text-xs text-white">
                  +91 9252409710
                </span>
              </div>
              {copied === "wp" ? (
                <Check className="size-3.5 shrink-0 text-white" />
              ) : (
                <Copy className="size-3.5 shrink-0 text-zinc-500" />
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function WhatsAppMonochromeIcon({ className = "" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={className}
    >
      <path d="M12.04 2C6.51 2 2.02 6.49 2.02 12.02c0 1.77.46 3.5 1.34 5.02L2 22l5.1-1.34a9.98 9.98 0 0 0 4.94 1.3h.01c5.53 0 10.02-4.49 10.02-10.02C22.07 6.49 17.57 2 12.04 2Zm5.82 14.23c-.25.7-1.44 1.34-1.99 1.42-.51.08-1.15.11-1.86-.12-.43-.14-.98-.32-1.69-.63-2.97-1.28-4.91-4.27-5.06-4.47-.15-.2-1.21-1.61-1.21-3.07 0-1.46.76-2.18 1.03-2.48.27-.3.59-.37.79-.37.2 0 .39 0 .56.01.18.01.42-.07.66.5.25.6.84 2.06.91 2.21.08.15.13.33.02.53-.1.2-.15.33-.3.5-.15.18-.32.4-.45.53-.15.15-.3.31-.13.61.18.3.78 1.29 1.68 2.09 1.15 1.03 2.13 1.35 2.43 1.5.3.15.48.13.65-.08.18-.2.75-.87.95-1.17.2-.3.4-.25.67-.15.27.1 1.74.82 2.04.97.3.15.5.22.57.35.08.13.08.73-.17 1.43Z" />
    </svg>
  );
}
