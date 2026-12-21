import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from "react";
import { Check, Copy, Eye, EyeOff, Info, Mail, X } from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";
import { GrainyOrangeBackdrop } from "@/components/auth/GrainyOrangeBackdrop";
import { ArrowFillButton } from "@/components/ui/ArrowFillButton";
import {
  isSupabaseConfigured,
  signInWithEmail,
} from "@/components/supabase/client";

export function LoginSection() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showHelp, setShowHelp] = useState(false);
  const [copiedKey, setCopiedKey] = useState<"email" | "wp" | null>(null);
  const helpRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!showHelp) return;
    const onPointerDown = (e: MouseEvent) => {
      if (helpRef.current && !helpRef.current.contains(e.target as Node)) {
        setShowHelp(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setShowHelp(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [showHelp]);

  const handleCopy = async (key: "email" | "wp", value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 1600);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsLoading(true);

    const res = await signInWithEmail(email, password);
    if (res.error) {
      setError(res.error);
      setIsLoading(false);
    }
  };

  return (
    <div className="relative grid min-h-screen w-full grid-cols-1 bg-[#080809] text-white md:grid-cols-2">
      {/* Invisible draggable titlebar strip for macOS / Windows */}
      <div
        className="pointer-events-auto fixed inset-x-0 top-0 z-30 h-9"
        style={{ WebkitAppRegion: "drag" } as CSSProperties}
      />

      {/* LEFT HALF (Full Height): Clean Dark Panel + Staggered Form Reveal */}
      <div className="relative flex min-h-screen flex-col justify-center border-b border-white/[0.08] bg-[#0b0b0d] px-8 py-14 sm:px-14 md:border-b-0 md:border-r lg:px-20">
        <div className="mx-auto w-full max-w-[380px]">
          <motion.h1
            initial={{ opacity: 0, scale: 1.32, y: "14vh" }}
            animate={{
              opacity: [0, 1, 1, 1],
              scale: [1.32, 1.2, 1.09, 1],
              y: ["14vh", "14vh", "7vh", "0vh"],
            }}
            transition={{
              duration: 1.9,
              times: [0, 0.25, 0.55, 1],
              ease: [0.22, 1, 0.36, 1],
            }}
            style={{ transformOrigin: "left center" }}
            className="text-[28px] font-semibold leading-tight tracking-[-0.02em] text-white"
          >
            Login PlayTrace.
          </motion.h1>

          {!isSupabaseConfigured ? (
            <motion.div
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.55, delay: 0.85, ease: [0.22, 1, 0.36, 1] }}
              className="mt-5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200"
            >
              Add <code className="font-mono">VITE_SUPABASE_URL</code> and{" "}
              <code className="font-mono">VITE_SUPABASE_ANON_KEY</code> in{" "}
              <code className="font-mono">.env</code> to enable login.
            </motion.div>
          ) : null}

          {error ? (
            <div className="mt-5 rounded-lg border border-red-500/35 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-200">
              {error}
            </div>
          ) : null}

          <form onSubmit={handleSubmit} className="mt-8 space-y-3.5">
            {/* Email Input with inline right label matching reference */}
            <motion.div
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.9, ease: [0.22, 1, 0.36, 1] }}
              className="flex h-11 items-center rounded-lg border border-white/[0.08] bg-[#161619] px-3.5 transition focus-within:border-white/25"
            >
              <input
                id="email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@playtrace.io"
                className="min-w-0 flex-1 bg-transparent text-[13.5px] text-white placeholder:text-zinc-500 focus:outline-none"
              />
              <label
                htmlFor="email"
                className="ml-3 shrink-0 select-none text-[12.5px] font-medium text-zinc-300"
              >
                Email
              </label>
            </motion.div>

            {/* Password Input with inline right label + eye toggle */}
            <motion.div
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 1.05, ease: [0.22, 1, 0.36, 1] }}
              className="flex h-11 items-center rounded-lg border border-white/[0.08] bg-[#161619] px-3.5 transition focus-within:border-white/25"
            >
              <input
                id="password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••••••"
                className="min-w-0 flex-1 bg-transparent text-[13.5px] text-white placeholder:text-zinc-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={
                  showPassword ? "Hide password" : "Show password"
                }
                className="ml-2 text-zinc-500 transition hover:text-zinc-200 cursor-pointer"
              >
                {showPassword ? (
                  <EyeOff className="size-3.5" />
                ) : (
                  <Eye className="size-3.5" />
                )}
              </button>
              <label
                htmlFor="password"
                className="ml-2.5 shrink-0 select-none text-[12.5px] font-medium text-zinc-300"
              >
                Password
              </label>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 1.2, ease: [0.22, 1, 0.36, 1] }}
              className="pt-2"
            >
              <ArrowFillButton
                type="submit"
                fullWidth
                btnText={isLoading ? "Signing in..." : "Login"}
                loading={isLoading}
                bgColor="#ffffff"
                textColor="#09090b"
                fillBgColor="#ff6a00"
                fillTextColor="#ffffff"
                hoverFillBgColor="#ff6a00"
                hoverFillTextColor="#ffffff"
                arrowColor="#ffffff"
                hoverArrowColor="#ffffff"
              />
            </motion.div>
          </form>
        </div>

        {/* Bottom-left Info ('i') Button + Forgot Password Contact Popover */}
        <motion.div
          ref={helpRef}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.5, delay: 1.35 }}
          className="absolute bottom-4 left-4 z-20"
        >
          <AnimatePresence>
            {showHelp ? (
              <motion.div
                initial={{ opacity: 0, y: 10, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 8, scale: 0.96 }}
                transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                className="mb-3 w-[310px] rounded-xl border border-white/15 bg-[#121216]/95 p-4 shadow-[0_20px_50px_-12px_rgba(0,0,0,0.95)] backdrop-blur-xl"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-[13px] font-semibold text-white">
                      Forgot Password?
                    </p>
                    <p className="mt-0.5 text-[11.5px] leading-relaxed text-zinc-400">
                      If you forgot your password, please contact support:
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowHelp(false)}
                    aria-label="Close help"
                    className="rounded-md p-1 text-zinc-500 transition hover:bg-white/10 hover:text-white cursor-pointer"
                  >
                    <X className="size-3.5" />
                  </button>
                </div>

                <div className="mt-3.5 space-y-2">
                  {/* Black & White Mail Contact */}
                  <button
                    type="button"
                    onClick={() =>
                      handleCopy("email", "yuvrajjsoni17@gmail.com")
                    }
                    className="flex w-full items-center justify-between gap-2.5 rounded-lg border border-white/10 bg-[#1a1a20] px-3 py-2 text-left transition hover:border-white/25 hover:bg-[#202028] cursor-pointer"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-white text-black">
                        <Mail className="size-3.5" strokeWidth={2.1} />
                      </span>
                      <span className="truncate font-mono text-[11.5px] text-white">
                        yuvrajjsoni17@gmail.com
                      </span>
                    </div>
                    {copiedKey === "email" ? (
                      <Check className="size-3.5 shrink-0 text-white" />
                    ) : (
                      <Copy className="size-3.5 shrink-0 text-zinc-500" />
                    )}
                  </button>

                  {/* Black & White WhatsApp Contact */}
                  <button
                    type="button"
                    onClick={() => handleCopy("wp", "+91 9252409710")}
                    className="flex w-full items-center justify-between gap-2.5 rounded-lg border border-white/10 bg-[#1a1a20] px-3 py-2 text-left transition hover:border-white/25 hover:bg-[#202028] cursor-pointer"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-white text-black">
                        <WhatsAppMonochromeIcon className="size-3.5" />
                      </span>
                      <span className="truncate font-mono text-[11.5px] text-white">
                        +91 9252409710
                      </span>
                    </div>
                    {copiedKey === "wp" ? (
                      <Check className="size-3.5 shrink-0 text-white" />
                    ) : (
                      <Copy className="size-3.5 shrink-0 text-zinc-500" />
                    )}
                  </button>
                </div>
              </motion.div>
            ) : null}
          </AnimatePresence>

          <button
            type="button"
            onClick={() => setShowHelp((prev) => !prev)}
            aria-label="Forgot password help"
            aria-expanded={showHelp}
            className={`flex size-8 items-center justify-center rounded-full border transition cursor-pointer ${
              showHelp
                ? "border-white bg-white text-black"
                : "border-white/15 bg-[#161619] text-zinc-300 hover:border-white/35 hover:text-white"
            }`}
          >
            <Info className="size-4" strokeWidth={2} />
          </button>
        </motion.div>
      </div>

      {/* RIGHT HALF (Full Height): Grainy Orange Artwork + PlayTrace Logo & Headline */}
      <div className="relative flex min-h-[420px] flex-col justify-start overflow-hidden bg-[#050506] p-8 pt-14 sm:p-12 sm:pt-16 md:min-h-screen">
        <GrainyOrangeBackdrop />

        {/* Top: PlayTrace Logo + Bold Animated Headline */}
        <div className="relative z-10">
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{
              duration: 0.7,
              delay: 1.15,
              ease: [0.22, 1, 0.36, 1],
            }}
            className="mb-6 flex items-center gap-3"
          >
            <img
              src="./icon.ico"
              alt="PlayTrace"
              draggable={false}
              className="h-11 w-11 object-contain drop-shadow-lg"
            />
            <span className="font-mono text-xs font-medium tracking-[0.22em] uppercase text-white/85">
              PlayTrace
            </span>
          </motion.div>

          <motion.h2
            initial={{ opacity: 0, scale: 1.38, y: "30vh" }}
            animate={{
              opacity: [0, 1, 1, 1],
              scale: [1.38, 1.24, 1.12, 1],
              y: ["30vh", "30vh", "22vh", "0vh"],
            }}
            transition={{
              duration: 2.4,
              times: [0, 0.25, 0.52, 1],
              ease: [0.22, 1, 0.36, 1],
            }}
            style={{ transformOrigin: "left center" }}
            className="text-3xl font-semibold leading-[1.08] tracking-[-0.03em] text-white sm:text-[40px]"
          >
            Record clean,
            <br />
            Scale faster.
          </motion.h2>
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
