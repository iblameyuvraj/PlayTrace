import { useEffect, useState, type CSSProperties, type FormEvent } from "react";
import { Clock, Eye, EyeOff, LockKeyhole } from "lucide-react";
import { motion } from "framer-motion";
import { ArrowFillButton } from "@/components/ui/ArrowFillButton";
import {
  isValidPin,
  updateProfilePin,
  verifyProfilePin,
  type ProfileRecord,
} from "@/components/supabase/profiles";

interface PinLockScreenProps {
  profile: ProfileRecord;
  onUnlocked: (updatedProfile?: ProfileRecord) => void;
}

interface LockoutState {
  failedAttempts: number;
  lockedUntil: number | null;
}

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

export function PinLockScreen({ profile, onUnlocked }: PinLockScreenProps) {
  const needsSetup = !profile.pin || !profile.pin.trim();
  const lockoutKey = `playtrace_pin_lockout_${profile.id}`;

  const [pin, setPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [showPin, setShowPin] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lockout, setLockout] = useState<LockoutState>(() =>
    readLockoutState(lockoutKey),
  );
  const [now, setNow] = useState(() => Date.now());

  const remainingMs =
    lockout.lockedUntil && lockout.lockedUntil > now
      ? lockout.lockedUntil - now
      : 0;
  const isLockedOut = !needsSetup && remainingMs > 0;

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

  const handleSubmit = async (e: FormEvent) => {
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

    if (needsSetup) {
      if (pin !== confirmPin) {
        setError("PINs do not match.");
        return;
      }
      setLoading(true);
      const res = await updateProfilePin(profile.id, pin);
      setLoading(false);
      if (!res.ok || !res.record) {
        setError(res.error || "Failed to save security PIN.");
        return;
      }
      saveLockoutState(lockoutKey, { failedAttempts: 0, lockedUntil: null });
      onUnlocked(res.record);
      return;
    }

    setLoading(true);
    const res = await verifyProfilePin(profile.id, pin);
    setLoading(false);

    if (!res.ok) {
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
        setError(
          `Incorrect PIN. ${attemptsLeft} attempt${attemptsLeft === 1 ? "" : "s"} left before ${nextCooldownLabel} cooldown.`,
        );
      }
      return;
    }

    saveLockoutState(lockoutKey, { failedAttempts: 0, lockedUntil: null });
    setLockout({ failedAttempts: 0, lockedUntil: null });
    onUnlocked();
  };

  return (
    <div className="relative flex min-h-screen w-full flex-col items-center justify-center bg-[#080809] px-6 text-white">
      {/* Draggable window titlebar strip */}
      <div
        className="pointer-events-auto fixed inset-x-0 top-0 z-30 h-9"
        style={{ WebkitAppRegion: "drag" } as CSSProperties}
      />

      <motion.div
        initial={{ opacity: 0, y: 14, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
        className="w-full max-w-[380px] rounded-2xl border border-white/[0.1] bg-[#0e0e13] p-7 shadow-2xl"
      >
        <div className="mb-5 flex items-center gap-3">
          <div className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-[#FF6A00]/35 bg-[#FF6A00]/15 text-[#FF6A00]">
            <LockKeyhole className="size-5" />
          </div>
          <div className="min-w-0">
            <p className="font-mono text-[10.5px] uppercase tracking-[0.2em] text-[#FF6A00]">
              {needsSetup
                ? "Security Setup"
                : isLockedOut
                  ? "Cooldown Active"
                  : "App Locked"}
            </p>
            <h1 className="truncate text-lg font-semibold tracking-tight text-white">
              {profile.cyber_cafe_name}
            </h1>
          </div>
        </div>

        <p className="mb-5 text-xs leading-relaxed text-zinc-400">
          {needsSetup
            ? "Create a 4–6 digit operator PIN for this PC so unauthorized users cannot open or change PlayTrace."
            : isLockedOut
              ? "Too many wrong PIN attempts. Unlocking is temporarily paused."
              : "Enter your operator PIN to unlock PlayTrace."}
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

        <form onSubmit={handleSubmit} className="space-y-3.5">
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
                  : needsSetup
                    ? "Create 4–6 digit PIN"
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

          {needsSetup ? (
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
                    : needsSetup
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
        </form>
      </motion.div>
    </div>
  );
}
