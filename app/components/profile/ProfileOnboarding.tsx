import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
} from "react";
import { ArrowLeft, Check, Eye, EyeOff, LockKeyhole, ShieldCheck } from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowFillButton } from "@/components/ui/ArrowFillButton";
import {
  WARP_CAROUSEL_CARDS,
  WarpCarousel,
  type WarpCard,
} from "@/components/ui/WarpCarousel";
import {
  detectSilentCoordinates,
  geocodeAddressSilently,
  lookupPincode,
  type LocationPayload,
  type SilentCoordsResult,
} from "@/lib/location";
import { collectSystemInfo, type SystemInfoPayload } from "@/lib/systemInfo";
import {
  isValidPin,
  upsertProfile,
  type ProfileRecord,
} from "@/components/supabase/profiles";

interface ProfileOnboardingProps {
  userId: string;
  userEmail: string | null;
  existingProfile?: ProfileRecord | null;
  onCompleted: (profile: ProfileRecord) => void;
}

type OnboardingStep = 1 | 2 | 3 | 4;

interface ProfileDraft {
  step?: OnboardingStep;
  cyberCafeName?: string;
  mobileNumber?: string;
  address?: string;
  pincode?: string;
  city?: string;
  stateName?: string;
}

function readDraft(userId: string): ProfileDraft | null {
  try {
    const raw = window.localStorage.getItem(`playtrace_profile_draft_${userId}`);
    return raw ? (JSON.parse(raw) as ProfileDraft) : null;
  } catch {
    return null;
  }
}

export function ProfileOnboarding({
  userId,
  userEmail,
  existingProfile,
  onCompleted,
}: ProfileOnboardingProps) {
  const draftKey = `playtrace_profile_draft_${userId}`;
  const initialDraft = useRef<ProfileDraft | null>(readDraft(userId)).current;

  const [step, setStep] = useState<OnboardingStep>(
    initialDraft?.step === 4
      ? 4
      : initialDraft?.step === 3
        ? 3
        : initialDraft?.step === 2
          ? 2
          : 1,
  );

  // Step 1: User / Center Details
  const [cyberCafeName, setCyberCafeName] = useState(
    initialDraft?.cyberCafeName ?? existingProfile?.cyber_cafe_name ?? "",
  );
  const [mobileNumber, setMobileNumber] = useState(
    (
      initialDraft?.mobileNumber ??
      existingProfile?.mobile_number ??
      ""
    )
      .replace(/\D/g, "")
      .slice(-10),
  );
  const [masterPin, setMasterPin] = useState(
    (existingProfile?.master_pin ?? "").replace(/\D/g, "").slice(0, 6),
  );
  const [userPin, setUserPin] = useState(
    (existingProfile?.user_pin ?? "").replace(/\D/g, "").slice(0, 6),
  );
  const [showPin, setShowPin] = useState(false);

  // Step 2: Location Details (visible) + silent coordinates (hidden)
  const [address, setAddress] = useState(
    initialDraft?.address ?? existingProfile?.location?.address ?? "",
  );
  const [pincode, setPincode] = useState(
    initialDraft?.pincode ?? existingProfile?.location?.pincode ?? "",
  );
  const [city, setCity] = useState(
    initialDraft?.city ?? existingProfile?.location?.city ?? "",
  );
  const [stateName, setStateName] = useState(
    initialDraft?.stateName ?? existingProfile?.location?.state ?? "",
  );
  const [lookingUpPin, setLookingUpPin] = useState(false);

  useEffect(() => {
    try {
      const payload: ProfileDraft = {
        step,
        cyberCafeName,
        mobileNumber,
        address,
        pincode,
        city,
        stateName,
      };
      window.localStorage.setItem(draftKey, JSON.stringify(payload));
    } catch {
      // ignore storage errors
    }
  }, [draftKey, step, cyberCafeName, mobileNumber, address, pincode, city, stateName]);

  const silentCoordsRef = useRef<SilentCoordsResult | null>(
    existingProfile?.location?.latitude != null &&
      existingProfile?.location?.longitude != null
      ? {
        latitude: existingProfile.location.latitude,
        longitude: existingProfile.location.longitude,
        accuracy_m: existingProfile.location.accuracy_m ?? null,
        city: existingProfile.location.city ?? null,
        state: existingProfile.location.state ?? null,
        country: existingProfile.location.country ?? null,
        source: existingProfile.location.source === "gps" ? "gps" : "ip",
      }
      : null,
  );

  // System info (right column WarpCarousel)
  const [systemInfo, setSystemInfo] = useState<SystemInfoPayload | null>(
    existingProfile?.system_info ?? null,
  );

  // ToS
  const [tosAccepted, setTosAccepted] = useState(
    Boolean(existingProfile?.tos_accepted),
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    collectSystemInfo()
      .then((info) => setSystemInfo(info))
      .catch(() => { });

    detectSilentCoordinates().then((coords) => {
      if (!coords) return;
      silentCoordsRef.current = coords;
      if (!city && coords.city) setCity(coords.city);
      if (!stateName && coords.state) setStateName(coords.state);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handlePincodeChange = async (value: string) => {
    const next = value.replace(/\D/g, "").slice(0, 6);
    setPincode(next);

    if (next.length === 6) {
      setLookingUpPin(true);
      const resolved = await lookupPincode(next);
      setLookingUpPin(false);
      if (resolved) {
        if (resolved.city) setCity(resolved.city);
        if (resolved.state) setStateName(resolved.state);
      }
    }
  };

  const handleStep1Next = (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!cyberCafeName.trim()) {
      setError("Please enter your Cyber Cafe / Game Center name.");
      return;
    }

    if (!/^\d{10}$/.test(mobileNumber)) {
      setError("Please enter a valid 10-digit mobile number.");
      return;
    }

    setStep(2);
  };

  const handleStep2Next = (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!address.trim()) {
      setError("Please enter your street address.");
      return;
    }
    if (pincode.trim().length < 5) {
      setError("Please enter a valid pincode / postal code.");
      return;
    }
    if (!city.trim()) {
      setError("Please enter your city.");
      return;
    }
    if (!stateName.trim()) {
      setError("Please enter your state.");
      return;
    }

    setStep(3);
  };

  const handleStep3Next = (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!tosAccepted) {
      setError("Please accept the Terms of Service to continue.");
      return;
    }

    setStep(4);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedAddress = address.trim();
    const trimmedPincode = pincode.trim();
    const trimmedCity = city.trim();
    const trimmedState = stateName.trim();

    if (!tosAccepted) {
      setError("Please accept the Terms of Service to continue.");
      setStep(3);
      return;
    }

    if (userPin.trim() && !isValidPin(userPin)) {
      setError("User PIN must be 4 to 6 digits (or leave empty).");
      return;
    }

    if (!isValidPin(masterPin)) {
      setError("Please enter a 4 to 6 digit Master PIN.");
      return;
    }

    if (userPin.trim() && userPin.trim() === masterPin.trim()) {
      setError("User PIN and Master PIN must be different.");
      return;
    }

    setSaving(true);

    const [latestSystem, geocoded] = await Promise.all([
      systemInfo ? Promise.resolve(systemInfo) : collectSystemInfo(),
      geocodeAddressSilently({
        address: trimmedAddress,
        city: trimmedCity,
        state: trimmedState,
        pincode: trimmedPincode,
      }),
    ]);

    const bgCoords = silentCoordsRef.current;
    const nowIso = new Date().toISOString();

    const locationPayload: LocationPayload = {
      address: trimmedAddress,
      pincode: trimmedPincode,
      city: trimmedCity,
      state: trimmedState,
      latitude: geocoded?.latitude ?? bgCoords?.latitude ?? null,
      longitude: geocoded?.longitude ?? bgCoords?.longitude ?? null,
      accuracy_m: geocoded ? null : (bgCoords?.accuracy_m ?? null),
      country: bgCoords?.country ?? null,
      source: geocoded ? "geocode" : (bgCoords?.source ?? "manual"),
      captured_at: nowIso,
    };

    const res = await upsertProfile({
      id: userId,
      email: userEmail,
      cyber_cafe_name: cyberCafeName.trim(),
      mobile_number: mobileNumber.trim(),
      master_pin: masterPin.trim(),
      user_pin: userPin.trim() || null,
      location: locationPayload,
      system_info: latestSystem,
      tos_accepted: true,
      tos_accepted_at: nowIso,
    });

    setSaving(false);

    if (!res.ok || !res.record) {
      setError(res.error || "Failed to save profile.");
      return;
    }

    try {
      window.localStorage.removeItem(draftKey);
    } catch {
      // ignore storage errors
    }

    onCompleted(res.record);
  };

  const telemetryCards: WarpCard[] = useMemo(() => {
    const cpuCores = systemInfo?.cpu_cores ? String(systemInfo.cpu_cores) : "--";
    const cpuModel = systemInfo?.cpu_model
      ? systemInfo.cpu_model.slice(0, 28)
      : "Detecting processor...";
    const ramTotal = systemInfo?.ram_total_gb
      ? String(Math.round(systemInfo.ram_total_gb))
      : "--";
    const ramFree =
      systemInfo && systemInfo.ram_free_gb > 0
        ? `${systemInfo.ram_free_gb} GB currently free`
        : "System unified memory";
    const diskFree =
      systemInfo?.disk_free_gb != null
        ? String(Math.round(systemInfo.disk_free_gb))
        : "--";
    const diskTotal =
      systemInfo?.disk_total_gb != null
        ? `of ${Math.round(systemInfo.disk_total_gb)} GB total`
        : "Local storage drive";
    const osType = systemInfo?.os_type || "Desktop";
    const archLabel = (systemInfo?.arch || "OS").toUpperCase();
    const fpShort = systemInfo?.device_fingerprint
      ? `HW ${systemInfo.device_fingerprint.slice(0, 12)}`
      : "Generating HW ID...";

    return [
      {
        ...WARP_CAROUSEL_CARDS[2],
        title: "Processor\nlogical cores",
        value: cpuCores,
        unit: "c",
        footer: cpuModel,
        detail: "ring",
        numeral: ["#fff3d6", "#ff8a3d"],
        accent: "#ff9d52",
        glow: "#ff6a00",
      },
      {
        ...WARP_CAROUSEL_CARDS[0],
        title: "Memory\ntotal RAM",
        value: ramTotal,
        unit: "GB",
        footer: ramFree,
        detail: "slider",
        labels: ["Free", "Total"],
      },
      {
        ...WARP_CAROUSEL_CARDS[3],
        title: "Local disk\navailable",
        value: diskFree,
        unit: "GB",
        footer: diskTotal,
        detail: "wave",
      },
      {
        ...WARP_CAROUSEL_CARDS[1],
        title: `Platform\n${osType}`,
        value: archLabel,
        unit: "",
        footer: fpShort,
        detail: "cross",
        labels: ["Device", "OS", "ID"],
      },
    ];
  }, [systemInfo]);

  return (
    <div className="relative grid min-h-screen w-full grid-cols-1 bg-[#080809] text-white md:grid-cols-2">
      {/* Invisible draggable titlebar strip matching LoginSection */}
      <div
        className="pointer-events-auto fixed inset-x-0 top-0 z-30 h-9"
        style={{ WebkitAppRegion: "drag" } as CSSProperties}
      />

      {/* LEFT HALF (Full Height): 3-Step User -> Location -> ToS Form */}
      <div className="relative flex min-h-screen flex-col justify-center border-b border-white/[0.08] bg-[#0b0b0d] px-8 py-14 sm:px-14 md:border-b-0 md:border-r lg:px-20">
        <div className="mx-auto w-full max-w-[420px]">
          {/* 3-Step Stepper Header */}
          <div className="mb-7 flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setError(null);
                setStep(1);
              }}
              className="flex items-center gap-1.5 text-left cursor-pointer"
            >
              <span
                className={`flex size-6 items-center justify-center rounded-full font-mono text-[11px] font-semibold transition ${step === 1
                  ? "bg-[#FF6A00] text-white"
                  : "bg-white text-black"
                  }`}
              >
                {step > 1 ? (
                  <Check className="size-3.5" strokeWidth={2.5} />
                ) : (
                  "1"
                )}
              </span>
              <span
                className={`text-xs font-medium ${step === 1 ? "text-white" : "text-zinc-400"
                  }`}
              >
                User
              </span>
            </button>

            <div className="h-px flex-1 bg-white/10">
              <div
                className={`h-full bg-[#FF6A00] transition-all duration-300 ${step >= 2 ? "w-full" : "w-0"
                  }`}
              />
            </div>

            <button
              type="button"
              disabled={step < 2}
              onClick={() => {
                if (step >= 2) {
                  setError(null);
                  setStep(2);
                }
              }}
              className={`flex items-center gap-1.5 text-left ${step >= 2 ? "cursor-pointer" : "cursor-default"
                }`}
            >
              <span
                className={`flex size-6 items-center justify-center rounded-full font-mono text-[11px] font-semibold transition ${step === 2
                  ? "bg-[#FF6A00] text-white"
                  : step > 2
                    ? "bg-white text-black"
                    : "border border-white/15 bg-[#141418] text-zinc-500"
                  }`}
              >
                {step > 2 ? (
                  <Check className="size-3.5" strokeWidth={2.5} />
                ) : (
                  "2"
                )}
              </span>
              <span
                className={`text-xs font-medium ${step === 2
                  ? "text-white"
                  : step > 2
                    ? "text-zinc-400"
                    : "text-zinc-500"
                  }`}
              >
                Location
              </span>
            </button>

            <div className="h-px flex-1 bg-white/10">
              <div
                className={`h-full bg-[#FF6A00] transition-all duration-300 ${step >= 3 ? "w-full" : "w-0"
                  }`}
              />
            </div>

            <button
              type="button"
              disabled={step < 3}
              onClick={() => {
                if (step >= 3) {
                  setError(null);
                  setStep(3);
                }
              }}
              className={`flex items-center gap-1.5 text-left ${step >= 3 ? "cursor-pointer" : "cursor-default"
                }`}
            >
              <span
                className={`flex size-6 items-center justify-center rounded-full font-mono text-[11px] font-semibold transition ${step === 3
                  ? "bg-[#FF6A00] text-white"
                  : step > 3
                    ? "bg-white text-black"
                    : "border border-white/15 bg-[#141418] text-zinc-500"
                  }`}
              >
                {step > 3 ? (
                  <Check className="size-3.5" strokeWidth={2.5} />
                ) : (
                  "3"
                )}
              </span>
              <span
                className={`text-xs font-medium ${step === 3
                  ? "text-white"
                  : step > 3
                    ? "text-zinc-400"
                    : "text-zinc-500"
                  }`}
              >
                TOS
              </span>
            </button>

            <div className="h-px flex-1 bg-white/10">
              <div
                className={`h-full bg-[#FF6A00] transition-all duration-300 ${step === 4 ? "w-full" : "w-0"
                  }`}
              />
            </div>

            <div className="flex items-center gap-1.5">
              <span
                className={`flex size-6 items-center justify-center rounded-full font-mono text-[11px] font-semibold transition ${step === 4
                  ? "bg-[#FF6A00] text-white"
                  : "border border-white/15 bg-[#141418] text-zinc-500"
                  }`}
              >
                4
              </span>
              <span
                className={`text-xs font-medium ${step === 4 ? "text-white" : "text-zinc-500"
                  }`}
              >
                PINs
              </span>
            </div>
          </div>

          {error ? (
            <div className="mb-5 rounded-lg border border-red-500/35 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-200">
              {error}
            </div>
          ) : null}

          <AnimatePresence mode="wait">
            {step === 1 ? (
              <motion.form
                key="step-1"
                initial={{ opacity: 0, x: -16 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -16 }}
                transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
                onSubmit={handleStep1Next}
                className="space-y-4"
              >
                <div>
                  <h1 className="text-[28px] font-semibold leading-tight tracking-[-0.02em] text-white">
                    User details.
                  </h1>
                  <p className="mt-1.5 text-[13.5px] text-zinc-400">
                    Enter your cyber cafe name and contact number.
                  </p>
                </div>

                <div className="space-y-3.5 pt-2">
                  {/* Cyber Cafe Name */}
                  <div className="flex h-11 items-center rounded-lg border border-white/[0.08] bg-[#161619] px-3.5 transition focus-within:border-white/25">
                    <input
                      id="cyber-cafe-name"
                      type="text"
                      required
                      value={cyberCafeName}
                      onChange={(e) => setCyberCafeName(e.target.value)}
                      placeholder="e.g. Apex Gaming Arena"
                      className="min-w-0 flex-1 bg-transparent text-[13.5px] text-white placeholder:text-zinc-500 focus:outline-none"
                    />
                    <label
                      htmlFor="cyber-cafe-name"
                      className="ml-3 shrink-0 select-none text-[12px] font-medium text-zinc-300"
                    >
                      Cafe Name
                    </label>
                  </div>

                  {/* Mobile Number */}
                  <div className="flex h-11 items-center rounded-lg border border-white/[0.08] bg-[#161619] px-3.5 transition focus-within:border-white/25">
                    <input
                      id="mobile-number"
                      type="tel"
                      inputMode="numeric"
                      maxLength={10}
                      pattern="[0-9]{10}"
                      required
                      value={mobileNumber}
                      onChange={(e) =>
                        setMobileNumber(
                          e.target.value.replace(/\D/g, "").slice(0, 10),
                        )
                      }
                      placeholder="9876543210"
                      className="min-w-0 flex-1 bg-transparent font-mono text-[13.5px] text-white placeholder:text-zinc-500 focus:outline-none"
                    />
                    <label
                      htmlFor="mobile-number"
                      className="ml-3 shrink-0 select-none text-[12px] font-medium text-zinc-300"
                    >
                      Mobile
                    </label>
                  </div>
                </div>

                <div className="pt-2">
                  <ArrowFillButton
                    type="submit"
                    fullWidth
                    btnText="Continue"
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
              </motion.form>
            ) : step === 2 ? (
              <motion.form
                key="step-2"
                initial={{ opacity: 0, x: 16 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -16 }}
                transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
                onSubmit={handleStep2Next}
                className="space-y-4"
              >
                <div>
                  <h1 className="text-[28px] font-semibold leading-tight tracking-[-0.02em] text-white">
                    Location details.
                  </h1>
                  <p className="mt-1.5 text-[13.5px] text-zinc-400">
                    Enter the exact address for{" "}
                    <span className="font-medium text-white">
                      {cyberCafeName || "your center"}
                    </span>
                    .
                  </p>
                </div>

                <div className="space-y-3 pt-2">
                  {/* Street Address */}
                  <div className="flex h-11 items-center rounded-lg border border-white/[0.08] bg-[#161619] px-3.5 transition focus-within:border-white/25">
                    <input
                      id="center-address"
                      type="text"
                      required
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      placeholder="Shop 12, Raja Park Main Road"
                      className="min-w-0 flex-1 bg-transparent text-[13.5px] text-white placeholder:text-zinc-500 focus:outline-none"
                    />
                    <label
                      htmlFor="center-address"
                      className="ml-3 shrink-0 select-none text-[12px] font-medium text-zinc-300"
                    >
                      Address
                    </label>
                  </div>

                  {/* Pincode + City */}
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="flex h-11 items-center rounded-lg border border-white/[0.08] bg-[#161619] px-3.5 transition focus-within:border-white/25">
                      <input
                        id="center-pincode"
                        type="text"
                        inputMode="numeric"
                        required
                        value={pincode}
                        onChange={(e) => handlePincodeChange(e.target.value)}
                        placeholder="302004"
                        className="min-w-0 flex-1 bg-transparent font-mono text-[13.5px] text-white placeholder:text-zinc-500 focus:outline-none"
                      />
                      <label
                        htmlFor="center-pincode"
                        className="ml-2 shrink-0 select-none text-[12px] font-medium text-zinc-300"
                      >
                        {lookingUpPin ? "..." : "Pincode"}
                      </label>
                    </div>

                    <div className="flex h-11 items-center rounded-lg border border-white/[0.08] bg-[#161619] px-3.5 transition focus-within:border-white/25">
                      <input
                        id="center-city"
                        type="text"
                        required
                        value={city}
                        onChange={(e) => setCity(e.target.value)}
                        placeholder="Jaipur"
                        className="min-w-0 flex-1 bg-transparent text-[13.5px] text-white placeholder:text-zinc-500 focus:outline-none"
                      />
                      <label
                        htmlFor="center-city"
                        className="ml-2 shrink-0 select-none text-[12px] font-medium text-zinc-300"
                      >
                        City
                      </label>
                    </div>
                  </div>

                  {/* State */}
                  <div className="flex h-11 items-center rounded-lg border border-white/[0.08] bg-[#161619] px-3.5 transition focus-within:border-white/25">
                    <input
                      id="center-state"
                      type="text"
                      required
                      value={stateName}
                      onChange={(e) => setStateName(e.target.value)}
                      placeholder="Rajasthan"
                      className="min-w-0 flex-1 bg-transparent text-[13.5px] text-white placeholder:text-zinc-500 focus:outline-none"
                    />
                    <label
                      htmlFor="center-state"
                      className="ml-3 shrink-0 select-none text-[12px] font-medium text-zinc-300"
                    >
                      State
                    </label>
                  </div>
                </div>

                {/* Back + Continue Row */}
                <div className="flex items-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setStep(1);
                    }}
                    className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full border border-white/15 bg-[#161619] px-4 text-xs font-medium text-zinc-300 transition hover:border-white/30 hover:text-white cursor-pointer"
                  >
                    <ArrowLeft className="size-3.5" />
                    <span>Back</span>
                  </button>

                  <div className="flex-1">
                    <ArrowFillButton
                      type="submit"
                      fullWidth
                      btnText="Continue"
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
                </div>
              </motion.form>
            ) : step === 3 ? (
              <motion.form
                key="step-3"
                initial={{ opacity: 0, x: 16 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -16 }}
                transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
                onSubmit={handleStep3Next}
                className="space-y-4"
              >
                <div>
                  <div className="flex items-center gap-2.5">
                    <ShieldCheck className="size-6 shrink-0 text-[#FF6A00]" />
                    <h1 className="text-[28px] font-semibold leading-tight tracking-[-0.02em] text-white">
                      Terms of Service.
                    </h1>
                  </div>
                  <p className="mt-1.5 text-[13.5px] text-zinc-400">
                    Please review the PlayTrace operator agreement before
                    activating this station.
                  </p>
                </div>

                {/* Full Open Terms & Conditions (no cramped scroll box) */}
                <div className="space-y-3.5 border-y border-white/[0.08] py-4 text-[12.5px] leading-relaxed text-zinc-400">
                  <div className="flex gap-3">
                    <span className="pt-0.5 font-mono text-[11px] font-semibold text-[#FF6A00]">
                      01
                    </span>
                    <p>
                      <strong className="font-medium text-white">
                        Authorized Center &amp; Consent:
                      </strong>{" "}
                      You confirm that you are the authorized owner or operator
                      of{" "}
                      <span className="text-zinc-200">
                        {cyberCafeName || "this gaming center"}
                      </span>{" "}
                      and will notify players that active gameplay footage and
                      hardware telemetry are captured on enabled PCs.
                    </p>
                  </div>

                  <div className="flex gap-3">
                    <span className="pt-0.5 font-mono text-[11px] font-semibold text-[#FF6A00]">
                      02
                    </span>
                    <p>
                      <strong className="font-medium text-white">
                        Gameplay-Only Capture:
                      </strong>{" "}
                      PlayTrace is designed strictly for game-window video and
                      performance metrics. Operators must avoid recording
                      private banking, personal logins, or non-gameplay
                      sessions.
                    </p>
                  </div>

                  <div className="flex gap-3">
                    <span className="pt-0.5 font-mono text-[11px] font-semibold text-[#FF6A00]">
                      03
                    </span>
                    <p>
                      <strong className="font-medium text-white">
                        Data Processing &amp; Licensing:
                      </strong>{" "}
                      Uploaded gameplay chunks, game tags, and anonymized system
                      metadata are stored securely and may be curated and
                      licensed by PlayTrace for AI research and training.
                    </p>
                  </div>

                  <div className="flex gap-3">
                    <span className="pt-0.5 font-mono text-[11px] font-semibold text-[#FF6A00]">
                      04
                    </span>
                    <p>
                      <strong className="font-medium text-white">
                        Device &amp; Network Integrity:
                      </strong>{" "}
                      PlayTrace uses a capped local buffer and hardware encoding
                      to minimize impact. You agree not to tamper with device
                      identifiers or security controls.
                    </p>
                  </div>
                </div>

                {/* Checkbox clearly below full Terms */}
                <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-white/[0.08] bg-[#141418] p-3.5 transition hover:border-white/20 select-none">
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={tosAccepted}
                    onClick={() => setTosAccepted((v) => !v)}
                    className={`mt-0.5 flex size-4 shrink-0 items-center justify-center rounded border transition cursor-pointer ${tosAccepted
                        ? "border-[#FF6A00] bg-[#FF6A00] text-white"
                        : "border-white/25 bg-[#161619] text-transparent hover:border-white/45"
                      }`}
                  >
                    <Check className="size-3" strokeWidth={3} />
                  </button>
                  <div className="text-xs leading-snug text-zinc-300">
                    I have read and accept the{" "}
                    <span className="font-medium text-white">
                      PlayTrace Terms of Service
                    </span>{" "}
                    and center registration agreement.
                  </div>
                </label>

                {/* Back + Continue to Step 4 */}
                <div className="flex items-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setStep(2);
                    }}
                    className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full border border-white/15 bg-[#161619] px-4 text-xs font-medium text-zinc-300 transition hover:border-white/30 hover:text-white cursor-pointer"
                  >
                    <ArrowLeft className="size-3.5" />
                    <span>Back</span>
                  </button>

                  <div className="flex-1">
                    <ArrowFillButton
                      type="submit"
                      fullWidth
                      btnText="Continue"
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
                </div>
              </motion.form>
            ) : (
              <motion.form
                key="step-4"
                initial={{ opacity: 0, x: 16 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 16 }}
                transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
                onSubmit={handleSubmit}
                className="space-y-4"
              >
                <div>
                  <div className="flex items-center gap-2.5">
                    <LockKeyhole className="size-6 shrink-0 text-[#FF6A00]" />
                    <h1 className="text-[28px] font-semibold leading-tight tracking-[-0.02em] text-white">
                      Security PINs.
                    </h1>
                  </div>
                  <p className="mt-1.5 text-[13.5px] text-zinc-400">
                    Set a staff User PIN (status only) and your admin Master PIN.
                  </p>
                </div>

                <div className="space-y-3.5 pt-2">
                  {/* First: User PIN */}
                  <div className="space-y-1.5">
                    <div className="flex h-11 items-center rounded-lg border border-white/[0.08] bg-[#161619] px-3.5 transition focus-within:border-white/25">
                      <input
                        id="user-pin"
                        type={showPin ? "text" : "password"}
                        inputMode="numeric"
                        maxLength={6}
                        value={userPin}
                        onChange={(e) =>
                          setUserPin(
                            e.target.value.replace(/\D/g, "").slice(0, 6),
                          )
                        }
                        placeholder="Optional 4–6 digit staff PIN"
                        className="min-w-0 flex-1 bg-transparent font-mono text-[13.5px] tracking-[0.2em] text-white placeholder:tracking-normal placeholder:font-sans placeholder:text-zinc-500 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPin((v) => !v)}
                        aria-label={showPin ? "Hide PINs" : "Show PINs"}
                        className="ml-2 text-zinc-400 transition hover:text-white cursor-pointer"
                      >
                        {showPin ? (
                          <EyeOff className="size-3.5" />
                        ) : (
                          <Eye className="size-3.5" />
                        )}
                      </button>
                      <label
                        htmlFor="user-pin"
                        className="ml-3 shrink-0 select-none text-[12px] font-medium text-zinc-300"
                      >
                        User PIN
                      </label>
                    </div>
                    <p className="px-1 text-[11px] text-zinc-500">
                      Staff view only: shows queued uploads, signal strength &amp; remaining storage bar.
                    </p>
                  </div>

                  {/* Second: Master PIN */}
                  <div className="space-y-1.5">
                    <div className="flex h-11 items-center rounded-lg border border-white/[0.08] bg-[#161619] px-3.5 transition focus-within:border-white/25">
                      <input
                        id="master-pin"
                        type={showPin ? "text" : "password"}
                        inputMode="numeric"
                        maxLength={6}
                        pattern="[0-9]{4,6}"
                        required
                        value={masterPin}
                        onChange={(e) =>
                          setMasterPin(
                            e.target.value.replace(/\D/g, "").slice(0, 6),
                          )
                        }
                        placeholder="Required 4–6 digit owner PIN"
                        className="min-w-0 flex-1 bg-transparent font-mono text-[13.5px] tracking-[0.2em] text-white placeholder:tracking-normal placeholder:font-sans placeholder:text-zinc-500 focus:outline-none"
                      />
                      <label
                        htmlFor="master-pin"
                        className="ml-3 shrink-0 select-none text-[12px] font-medium text-[#FF6A00]"
                      >
                        Master PIN
                      </label>
                    </div>
                    <p className="px-1 text-[11px] text-zinc-500">
                      Full admin access: manage games, recordings, settings &amp; PINs.
                    </p>
                  </div>

                  {userPin.trim() &&
                  masterPin.trim() &&
                  userPin.trim() === masterPin.trim() ? (
                    <p className="rounded-lg border border-red-500/35 bg-red-500/10 px-3 py-2 text-xs text-red-200">
                      User PIN and Master PIN cannot be the same.
                    </p>
                  ) : null}
                </div>

                {/* Back + Final Save Row */}
                <div className="flex items-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setStep(3);
                    }}
                    className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full border border-white/15 bg-[#161619] px-4 text-xs font-medium text-zinc-300 transition hover:border-white/30 hover:text-white cursor-pointer"
                  >
                    <ArrowLeft className="size-3.5" />
                    <span>Back</span>
                  </button>

                  <div className="flex-1">
                    <ArrowFillButton
                      type="submit"
                      fullWidth
                      disabled={
                        saving ||
                        Boolean(
                          userPin.trim() &&
                            masterPin.trim() &&
                            userPin.trim() === masterPin.trim(),
                        )
                      }
                      btnText={saving ? "Saving..." : "Save Profile"}
                      loading={saving}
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
                </div>
              </motion.form>
            )}
          </AnimatePresence>
        </div>

        {/* Bottom-left Operator Email */}
        {userEmail ? (
          <div className="absolute bottom-4 left-4 z-20">
            <span className="font-mono text-[11px] text-zinc-500">
              {userEmail}
            </span>
          </div>
        ) : null}
      </div>

      {/* RIGHT HALF (Full Height): WarpCarousel System Telemetry View */}
      <div className="relative flex min-h-[440px] flex-col overflow-hidden bg-[#060608] md:min-h-screen">
        {/* Top Floating Header inside Right Half */}
        <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-center p-6 pt-11 sm:px-8">
          <div className="flex items-center gap-2.5">
            <img
              src="./icon.ico"
              alt="PlayTrace"
              draggable={false}
              className="h-7 w-7 object-contain"
            />
            <p className="font-mono text-[10.5px] uppercase tracking-[0.2em] text-white/75">
              System Telemetry
            </p>
          </div>
        </div>

        {/* Full-bleed WebGL2 WarpCarousel */}
        <div className="flex-1">
          <WarpCarousel
            cards={telemetryCards}
            background="#060608"
            step={1}
            interval={3.8}
            ariaLabel="System hardware telemetry cards"
            style={{ width: "100%", height: "100%", minHeight: 440 }}
          />
        </div>

        {/* Bottom Subtle Hint */}
        <div className="pointer-events-none absolute inset-x-0 bottom-4 z-20 text-center">
          <span className="font-mono text-[10.5px] tracking-wider text-zinc-500">
            Drag or click cards to inspect captured device specs
          </span>
        </div>
      </div>
    </div>
  );
}
