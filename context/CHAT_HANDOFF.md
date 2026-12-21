# PlayTrace — Project & Conversation Context Handoff

**Last updated:** 2026-12-22 (IST)  
**Repository:** `https://github.com/iblameyuvraj/PlayTrace` (`main`)  
**Purpose:** Continuing development & Phase 0 Windows testing on the user's Windows system.

---

## 1. Product Vision & Business Model

- **App Name:** **PlayTrace**
- **Goal:** Lightweight desktop capture & telemetry agent installed across **50+ cyber-cafe / gaming-center PCs** to capture gameplay video chunks tagged with the played game/app, buffer them locally, and upload them to cloud storage for dataset curation and B2B licensing/selling.
- **Tech Stack Decision:** Originally considered Rust, switched to **Electron + Vite + React + TypeScript + Tailwind CSS v4** (`electron` + `app/` folder layout, **no `src/` directory**) so iteration is fast while heavy capture/encoding is offloaded to native OS APIs / GPU FFmpeg.
- **Cloud / Storage Direction:** User noted access to a 5 TB Jio-approved Google Drive Pro plan during early discussion; final upload architecture uses short-lived server-issued upload URLs with resumable chunked uploads (`pending_upload` -> `uploaded`, no storage keys stored inside the client app).
- **Platform Order:** **Windows cyber-cafe PCs first** (Phase 0–3), **macOS later** (Phase 4).

---

## 2. Implemented Features in Repository (macOS Dev Build Verified)

1. **Splash / Preloader (`app/components/loading/PixelLoader.tsx`, `PlayTracePreloader.tsx`)**
   - Black background, orange pixel `PLAY` + white pixel `TRACE` on one line, animated pop-in pixel reveal, shown at launch and after onboarding/app-selection before entering dashboard.
2. **Auth (`app/auth/login/page.tsx`, `LoginSection.tsx`, `GrainyOrangeBackdrop.tsx`)**
   - Full-screen 50/50 split login backed by Supabase auth (`app/components/supabase/client.ts`).
   - Left side: animated copy + login form + reusable `ArrowFillButton` (`app/components/ui/ArrowFillButton.tsx`) + bottom-left `i` forgot-password popover (monochrome Mail & WhatsApp details: `yuvrajjsoni17@gmail.com`, `+91 9252409710`).
   - Right side: Bayer 4×4 throttled (~8.3 fps) dither orange backdrop + animated PT logo (`public/icon.ico`, `public/logo.jpg`).
3. **3-Step Profile Onboarding (`app/components/profile/ProfileOnboarding.tsx`, `supabase/profile.sql`)**
   - `profiles` Supabase table uses `uuid` (auth user id) as primary key, plus `cyber_cafe_name`, `mobile_number` (10-digit constraint), `location` JSONB (`address`, `pincode`, `state`, `city`, silent lat/lng via `app/lib/location.ts`), `system_info` JSONB (hardware device fingerprint, OS, CPU, RAM, disk from `electron/main.cjs`), `selected_apps`, and `tos_accepted_at`.
   - Separate steps: User Details -> Location Details -> Full ToS Acceptance (with checkbox). State persists cleanly across tab/app switches.
4. **Dynamic App & Game Discovery (`electron/appsDiscovery.cjs`, `app/components/apps/AppSelector.tsx`)**
   - Dynamically scans Steam, Epic Games, Riot Games, macOS `/Applications`, Windows Start Menu shortcuts, plus custom `.app` / `.exe` picker (`apps:pickCustom`).
   - Filters out system settings / browsers / productivity clutter in discovery, while `apps:resolveIcons` resolves **256×256 Retina OS icons** via `sips -Z 256` on macOS (avoiding Electron 38 macOS `SIGTRAP` in `app.getFileIcon`) and `256×256` icons on Windows for **any** selected or recorded app/game.
5. **Dashboard (`app/components/dashboard/DashboardShell.tsx`)**
   - Collapsible/toggleable sidebar (top logo only + `Home`, `Previous Recordings`, `Settings`, `About`; no redundant edit profile / sign out clutter in sidebar).
   - **Home (`HomePage.tsx`):** System metrics, whitelisted apps, local buffer path & pending chunk count.
   - **Previous Recordings (`RecordingsPage.tsx`):** Reads local `buffer/` (`recording`, `pending_upload`, `uploaded`) + `<chunk>.json` metadata sidecar + `Preview Folder Layout` helper. Supports macOS Finder-style `ViewSwitcherPill` (`grid`, `list`, `columns`, `gallery`), glass `IconFolder` cards (`app/components/ui/IconFolder.tsx`) grouped by date, and crisp `AppLogo` (`app/components/ui/AppLogo.tsx`) showing the actual played app/game logo (real OS PNG -> brand SVG -> 2-letter monogram, never generic gamepad-only icons).
   - **Settings (`SettingsPage.tsx`):** Capture resolution, FPS, chunk interval, max local buffer cap, upload throttling toggle (`playtrace_capture_settings` in `localStorage` — ready to wire to main-process IPC in Phase 2).

---

## 3. Current Status & Next Action on Windows

- **Latest verification:** `npm run build` (`tsc --noEmit && vite build`) passed cleanly on macOS prior to pushing `main`.
- **Current milestone:** **Ready to run Phase 0** on Windows cyber-cafe test machines (weakest PC + NVIDIA + AMD + Intel-only PC) as detailed in [RECORDING_PLAN.md](./RECORDING_PLAN.md).
- **Note for Windows setup:** Copy `.env.example` to `.env` and populate `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`, then run `npm install` and `npm run electron:dev`.
