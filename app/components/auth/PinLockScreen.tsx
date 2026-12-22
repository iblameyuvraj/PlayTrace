import { useEffect, useState, type CSSProperties, type FormEvent } from "react";
import {
  ArrowLeft,
  Clock,
  Eye,
  EyeOff,
  KeyRound,
  LockKeyhole,
  Mail,
} from "lucide-react";
import { motion } from "framer-motion";
import { ArrowFillButton } from "@/components/ui/ArrowFillButton";
import { emitAppLog } from "@/lib/logsSync";
import { supabase } from "@/components/supabase/client";
import {
  isValidPin,
  updateProfilePins,
  verifyProfilePin,
  type PinRole,
  type ProfileRecord,
} from "@/components/supabase/profiles";

interface PinLockScreenProps {
  profile: ProfileRecord;
  userEmail?: string | null;
  onUnlocked: (role: PinRole, updatedProfile?: ProfileRecord) => void;
}

interface LockoutState {
  failedAttempts: number;
  lockedUntil: number | null;
}

type ScreenMode = "unlock" | "setup" | "forgot_password" | "reset_pin";

const ONE_MIN_MS = 60 * 1000;
const FIFTEEN_MIN_MS = 15 * 60 * 1000;

function readLockoutState(storageKey: string): LockoutState {
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return { failedAttempts: 0, lockedUntil: null };
    const parsed = JSON.parse(raw) as Partial<LockoutState>;
    return {
      failedAttempts:
        typeof parsed.failedAttempts === "number" && parsed.failedAttempts >= 0
          ? Math.floor(parsed.failedAttempts)
          : 0,
      lockedUntil:
        typeof parsed.lockedUntil === "number" && parsed.lockedUntil > Date.now()
          ? parsed.lockedUntil
          : null,
    };
  } catch {
    return { failedAttempts: 0, lockedUntil: null };
  }
}

function saveLockoutState(storageKey: string, state: LockoutState) {
  try {
    if (state.failedAttempts === 0 && !state.lockedUntil) {
      window.localStorage.removeItem(storageKey);
    } else {
      window.localStorage.setItem(storageKey, JSON.stringify(state));
    }
  } catch {
    // ignore storage errors
  }
}

function formatCountdown(msRemaining: number): string {
  const totalSec = Math.max(0, Math.ceil(msRemaining / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function WhatsAppMonochromeIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.85}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
      <path d="M9.5 9.2c.2-.4.4-.4.7-.4h.5c.2 0 .4.1.5.4l.6 1.4c.1.2 0 .4-.1.6l-.4.5c.5.9 1.3 1.7 2.2 2.2l.5-.4c.2-.1.4-.2.6-.1l1.4.6c.3.1.4.3.4.5v.5c0 .3 0 .5-.4.7-.5.3-1.4.4-2.5 0-1.6-.6-3.7-2.7-4.3-4.3-.4-1.1-.3-2 0-2.5z" />
    </svg>
  );
}

export function PinLockScreen({
  profile,
  userEmail,
  onUnlocked,
}: PinLockScreenProps) {
  const needsSetup = !profile.master_pin || !profile.master_pin.trim();
  const lockoutKey = `playtrace_pin_lockout_${profile.id}`;
  const effectiveEmail = (userEmail || profile.email || "").trim();

  const [mode, setMode] = useState<ScreenMode>(
    needsSetup ? "setup" : "unlock",
  );
  const [pin, setPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [showPin, setShowPin] = useState(false);
  const [accountPassword, setAccountPassword] = useState("");
  const [showAccountPassword, setShowAccountPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lockout, setLockout] = useState<LockoutState>(() =>
    readLockoutState(lockoutKey),
  );
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (needsSetup) setMode("setup");
  }, [needsSetup]);

  const remainingMs =
    lockout.lockedUntil && lockout.lockedUntil > now
      ? lockout.lockedUntil - now
      : 0;
  const isLockedOut = mode === "unlock" && remainingMs > 0;

  useEffect(() => {
    setLockout(readLockoutState(lockoutKey));
    setNow(Date.now());
  }, [lockoutKey]);

  useEffect(() => {
    if (!lockout.lockedUntil) return;
    const tick = () => {
      const current = Date.now();
      setNow(current);
      if (lockout.lockedUntil && current >= lockout.lockedUntil) {
        const cleared: LockoutState = {
          failedAttempts: lockout.failedAttempts,
          lockedUntil: null,
        };
        setLockout(cleared);
        saveLockoutState(lockoutKey, cleared);
      }
    };
    tick();
    const id = window.setInterval(tick, 500);
    return () => window.clearInterval(id);
  }, [lockout.lockedUntil, lockout.failedAttempts, lockoutKey]);

  const handleVerifyAccountPassword = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!supabase || !effectiveEmail) {
      setError("Account email unavailable. Contact operator support below.");
      return;
    }
    if (!accountPassword) {
      setError("Enter your PlayTrace login password.");
      return;
    }

    setLoading(true);
    const { error: authErr } = await supabase.auth.signInWithPassword({
      email: effectiveEmail,
      password: accountPassword,
    });
    setLoading(false);

    if (authErr) {
      setError("Incorrect account password.");
      return;
    }

    setAccountPassword("");
    setPin("");
    setConfirmPin("");
    setMode("reset_pin");
  };

  const handlePinSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (isLockedOut) {
      setError(
        `Too many failed attempts. Try again in ${formatCountdown(remainingMs)}.`,
      );
      return;
    }

    if (!isValidPin(pin)) {
      setError("Enter a 4 to 6 digit numeric PIN.");
      return;
    }

    if (mode === "setup" || mode === "reset_pin") {
      if (pin !== confirmPin) {
        setError("PINs do not match.");
        return;
      }
      setLoading(true);
      const res = await updateProfilePins(profile.id, { master_pin: pin });
      setLoading(false);
      if (!res.ok || !res.record) {
        setError(res.error || "Failed to save Master PIN.");
        return;
      }
      saveLockoutState(lockoutKey, { failedAttempts: 0, lockedUntil: null });
      setLockout({ failedAttempts: 0, lockedUntil: null });
      void emitAppLog({
        level: mode === "setup" ? "info" : "success",
        tag: "PIN",
        message:
          mode === "setup"
            ? "Master PIN configured for this PlayTrace station."
            : "Master PIN reset verified via account password.",
        meta: { mode, profileId: profile.id },
      });
      onUnlocked("master", res.record);
      return;
    }

    setLoading(true);
    const res = await verifyProfilePin(profile.id, pin);
    setLoading(false);

    if (!res.ok || !res.role) {
      setPin("");
      const nextAttempts = lockout.failedAttempts + 1;

      if (nextAttempts % 3 === 0) {
        const durationMs = nextAttempts === 3 ? ONE_MIN_MS : FIFTEEN_MIN_MS;
        const durationLabel = nextAttempts === 3 ? "1 minute" : "15 minutes";
        const nextState: LockoutState = {
          failedAttempts: nextAttempts,
          lockedUntil: Date.now() + durationMs,
        };
        setLockout(nextState);
        saveLockoutState(lockoutKey, nextState);
        setNow(Date.now());
        void emitAppLog({
          level: "error",
          tag: "PIN",
          message: `3 failed PIN attempts — station locked for ${durationLabel}.`,
          meta: {
            critical: nextAttempts > 3,
            failedAttempts: nextAttempts,
            cooldownLabel: durationLabel,
            profileId: profile.id,
          },
        });
        setError(
          `3 incorrect attempts. PIN entry locked for ${durationLabel}.`,
        );
      } else {
        const attemptsLeft = 3 - (nextAttempts % 3);
        const nextCooldownLabel =
          nextAttempts < 3 ? "1 min" : "15 min";
        const nextState: LockoutState = {
          failedAttempts: nextAttempts,
          lockedUntil: null,
        };
        setLockout(nextState);
        saveLockoutState(lockoutKey, nextState);
        void emitAppLog({
          level: "warn",
          tag: "PIN",
          message: `Incorrect PIN entered (${attemptsLeft} attempt${attemptsLeft === 1 ? "" : "s"} left before ${nextCooldownLabel} cooldown).`,
          meta: { failedAttempts: nextAttempts, profileId: profile.id },
        });
        setError(
          `Incorrect PIN. ${attemptsLeft} attempt${attemptsLeft === 1 ? "" : "s"} left before ${nextCooldownLabel} cooldown.`,
        );
      }
      return;
    }

    saveLockoutState(lockoutKey, { failedAttempts: 0, lockedUntil: null });
    setLockout({ failedAttempts: 0, lockedUntil: null });
    void emitAppLog({
      level: "success",
      tag: "PIN",
      message: `Station unlocked in ${res.role === "master" ? "Master Admin" : "Staff User"} mode.`,
      meta: { role: res.role, profileId: profile.id },
    });
    onUnlocked(res.role);
  };

  const badgeLabel =
    mode === "setup"
      ? "Master PIN Setup"
      : mode === "forgot_password"
        ? "Verify Account"
        : mode === "reset_pin"
          ? "Reset Master PIN"
          : isLockedOut
            ? "Cooldown Active"
            : "App Locked";

  const description =
    mode === "setup"
      ? "Create a 4–6 digit Master PIN for full admin access to PlayTrace."
      : mode === "forgot_password"
        ? `Confirm your PlayTrace account password${effectiveEmail ? ` (${effectiveEmail})` : ""} to reset your Master PIN.`
        : mode === "reset_pin"
          ? "Password verified. Set a new 4–6 digit Master PIN."
          : isLockedOut
            ? "Too many wrong PIN attempts. Unlocking is temporarily paused."
            : "Enter Master PIN (full access) or User PIN (queue & status view).";

  return (
    <div className="pt-themed-app relative flex min-h-screen w-full flex-col items-center justify-center bg-[#080809] px-6 text-white">
      {/* Draggable window titlebar strip */}
      <div
        className="pointer-events-auto fixed inset-x-0 top-0 z-30 h-9"
        style={{ WebkitAppRegion: "drag" } as CSSProperties}
      />

      <motion.div
        initial={{ opacity: 0, y: 14, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
        className="w-full max-w-[390px] rounded-2xl border border-white/[0.1] bg-[#0e0e13] p-7 shadow-2xl"
      >
        <div className="mb-5 flex items-center gap-3">
          <div className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-[#FF6A00]/35 bg-[#FF6A00]/15 text-[#FF6A00]">
            {mode === "forgot_password" ? (
              <KeyRound className="size-5" />
            ) : (
              <LockKeyhole className="size-5" />
            )}
          </div>
          <div className="min-w-0">
            <p className="font-mono text-[10.5px] uppercase tracking-[0.2em] text-[#FF6A00]">
              {badgeLabel}
            </p>
            <h1 className="truncate text-lg font-semibold tracking-tight text-white">
              {profile.cyber_cafe_name}
            </h1>
          </div>
        </div>

        <p className="mb-5 text-xs leading-relaxed text-zinc-400">
          {description}
        </p>

        {isLockedOut ? (
          <div className="mb-4 flex items-center justify-between rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-100">
            <span className="flex items-center gap-2 font-medium">
              <Clock className="size-3.5 text-amber-400" />
              <span>Retry available in</span>
            </span>
            <span className="font-mono text-sm font-semibold text-white">
              {formatCountdown(remainingMs)}
            </span>
          </div>
        ) : error ? (
          <div className="mb-4 rounded-lg border border-red-500/35 bg-red-500/10 px-3 py-2 text-xs text-red-200">
            {error}
          </div>
        ) : null}

        {mode === "forgot_password" ? (
          <div className="space-y-4">
            <form onSubmit={handleVerifyAccountPassword} className="space-y-3.5">
              <div className="flex h-11 items-center rounded-lg border border-white/[0.08] bg-[#161619] px-3.5 transition focus-within:border-[#FF6A00]/60">
                <input
                  id="forgot-pin-password"
                  type={showAccountPassword ? "text" : "password"}
                  autoFocus
                  required
                  value={accountPassword}
                  onChange={(e) => {
                    setError(null);
                    setAccountPassword(e.target.value);
                  }}
                  placeholder="Account login password"
                  className="min-w-0 flex-1 bg-transparent text-[13.5px] text-white placeholder:text-zinc-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowAccountPassword((v) => !v)}
                  aria-label={
                    showAccountPassword ? "Hide password" : "Show password"
                  }
                  className="ml-2 text-zinc-400 transition hover:text-white cursor-pointer"
                >
                  {showAccountPassword ? (
                    <EyeOff className="size-3.5" />
                  ) : (
                    <Eye className="size-3.5" />
                  )}
                </button>
              </div>

              <ArrowFillButton
                type="submit"
                disabled={loading}
                fullWidth
                btnText={loading ? "Checking..." : "Verify Password"}
                bgColor="#ffffff"
                textColor="#09090b"
                fillBgColor="#ff6a00"
                fillTextColor="#ffffff"
                hoverFillBgColor="#ff6a00"
                hoverFillTextColor="#ffffff"
                arrowColor="#ffffff"
                hoverArrowColor="#ffffff"
              />
            </form>

            {/* Support fallback */}
            <div className="rounded-xl border border-white/[0.07] bg-[#131318] p-3 text-[11px] text-zinc-400 space-y-1.5">
              <p className="font-medium text-zinc-300">
                Also forgot your login password?
              </p>
              <div className="flex items-center gap-2 font-mono text-zinc-300">
                <Mail className="size-3 shrink-0 text-white" />
                <span>yuvrajjsoni17@gmail.com</span>
              </div>
              <div className="flex items-center gap-2 font-mono text-zinc-300">
                <WhatsAppMonochromeIcon className="size-3 shrink-0 text-white" />
                <span>+91 9252409710</span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                setError(null);
                setAccountPassword("");
                setMode("unlock");
              }}
              className="inline-flex items-center gap-1.5 text-xs text-zinc-400 transition hover:text-white cursor-pointer"
            >
              <ArrowLeft className="size-3.5" />
              <span>Back to PIN unlock</span>
            </button>
          </div>
        ) : (
          <form onSubmit={handlePinSubmit} className="space-y-3.5">
            <div
              className={`flex h-11 items-center rounded-lg border border-white/[0.08] bg-[#161619] px-3.5 transition ${
                isLockedOut ? "opacity-50" : "focus-within:border-[#FF6A00]/60"
              }`}
            >
              <input
                id="app-pin-input"
                type={showPin ? "text" : "password"}
                inputMode="numeric"
                autoFocus
                disabled={isLockedOut || loading}
                maxLength={6}
                pattern="[0-9]{4,6}"
                required
                value={pin}
                onChange={(e) => {
                  setError(null);
                  setPin(e.target.value.replace(/\D/g, "").slice(0, 6));
                }}
                placeholder={
                  isLockedOut
                    ? `Locked (${formatCountdown(remainingMs)})`
                    : mode === "setup" || mode === "reset_pin"
                      ? "New 4–6 digit PIN"
                      : "Enter PIN"
                }
                className="min-w-0 flex-1 bg-transparent font-mono text-[14px] tracking-[0.25em] text-white placeholder:tracking-normal placeholder:font-sans placeholder:text-zinc-500 focus:outline-none disabled:cursor-not-allowed"
              />
              <button
                type="button"
                disabled={isLockedOut}
                onClick={() => setShowPin((v) => !v)}
                aria-label={showPin ? "Hide PIN" : "Show PIN"}
                className="ml-2 text-zinc-400 transition hover:text-white disabled:opacity-40 cursor-pointer"
              >
                {showPin ? (
                  <EyeOff className="size-3.5" />
                ) : (
                  <Eye className="size-3.5" />
                )}
              </button>
            </div>

            {mode === "setup" || mode === "reset_pin" ? (
              <div className="flex h-11 items-center rounded-lg border border-white/[0.08] bg-[#161619] px-3.5 transition focus-within:border-[#FF6A00]/60">
                <input
                  id="app-pin-confirm"
                  type={showPin ? "text" : "password"}
                  inputMode="numeric"
                  maxLength={6}
                  pattern="[0-9]{4,6}"
                  required
                  value={confirmPin}
                  onChange={(e) => {
                    setError(null);
                    setConfirmPin(e.target.value.replace(/\D/g, "").slice(0, 6));
                  }}
                  placeholder="Confirm PIN"
                  className="min-w-0 flex-1 bg-transparent font-mono text-[14px] tracking-[0.25em] text-white placeholder:tracking-normal placeholder:font-sans placeholder:text-zinc-500 focus:outline-none"
                />
              </div>
            ) : null}

            <div className="pt-1">
              <ArrowFillButton
                type="submit"
                disabled={loading || isLockedOut}
                fullWidth
                btnText={
                  isLockedOut
                    ? `Locked (${formatCountdown(remainingMs)})`
                    : loading
                      ? "Verifying..."
                      : mode === "setup" || mode === "reset_pin"
                        ? "Save PIN & Unlock"
                        : "Unlock App"
                }
                bgColor="#ffffff"
                textColor="#09090b"
                fillBgColor="#ff6a00"
                fillTextColor="#ffffff"
                hoverFillBgColor="#ff6a00"
                hoverFillTextColor="#ffffff"
                arrowColor="#ffffff"
                hoverArrowColor="#ffffff"
              />
            </div>

            {mode === "unlock" ? (
              <div className="pt-1 text-center">
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setAccountPassword("");
                    setMode("forgot_password");
                  }}
                  className="font-mono text-[11px] text-zinc-400 transition hover:text-[#FF6A00] cursor-pointer"
                >
                  Forgot PIN?
                </button>
              </div>
            ) : mode === "reset_pin" ? (
              <div className="pt-1 text-center">
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setPin("");
                    setConfirmPin("");
                    setMode("unlock");
                  }}
                  className="font-mono text-[11px] text-zinc-400 transition hover:text-white cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            ) : null}
          </form>
        )}
      </motion.div>
    </div>
  );
}
