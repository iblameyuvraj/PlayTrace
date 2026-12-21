# PlayTrace: Recording and Low-CPU Plan (Final)

PlayTrace records whitelisted games on cyber-cafe PCs into chunks and uploads them, without a noticeable FPS drop.

**Status:** ready to start Phase 0. The rest depends on Phase 0 passing.

> [!NOTE]
> **Pre-Phase 0 Alignment Check:** Section 1 specifies default quality `1080, 60 FPS`, while the Section 3 starter command uses `1280x720`, `fps=30`, `-b:v 3M`, `-g 60` (`540 GB/day` for 50 PCs at 8h/day). Confirm during Phase 0 whether `720p30 (3M)` or `1080p60 (5–8M, -g 120)` will be the default cyber-cafe preset, and update [SettingsPage.tsx](../app/components/dashboard/SettingsPage.tsx) defaults accordingly in Phase 2.

---

## 1. Decisions

| Topic | Decision |
| :--- | :--- |
| Platform order | Windows first. macOS later. |
| Capture | Game window only, using FFmpeg `gfxcapture` |
| FFmpeg | Pinned 8.1+ build shipped with the app |
| Default quality | 1080, 60 FPS |
| Audio | None in the first release |
| File safety | Fragmented MP4, about 2 s lost if FFmpeg is killed |
| Disk | Never delete a clip that has not uploaded |
| Consent | Handled offline on paper; app arms watcher and records automatically on launch |

---

## 2. Pipeline

```mermaid
flowchart LR
    W["Watcher: armed on launch"] -->|"game focused"| R["FFmpeg: window capture, GPU encode"]
    R --> B["buffer/recording"]
    B -->|"chunk closed"| P["buffer/pending_upload + JSON"]
    P -->|"no game focused"| U["Resumable upload"]
    U -->|"verified"| D["Eligible for deletion"]
```

---

## 3. FFmpeg and Capture

### Bundling
- Do not use `ffmpeg-static`: it ships FFmpeg 6.1.1, and `gfxcapture` needs 8.1+.
- Do not fall back to `ffmpeg` from `PATH`. The version is unknown and anyone using a shared PC could replace it.
- Ship one pinned build through `extraResources`, keep your own copy of the archive, and verify its SHA-256.
- The `libx264` fallback needs a GPL build. Include the licence and source offer, or use an LGPL build and skip software encoding.

### Base Command (not yet run on Windows; Phase 0 validates this)

```text
ffmpeg -hide_banner -loglevel warning
  -filter_complex "gfxcapture=hwnd=<HWND>:max_framerate=30:width=1280:height=720:resize_mode=scale_aspect,fps=30[v]"
  -map "[v]"
  -c:v h264_nvenc -preset p4 -b:v 3M -maxrate 3M -bufsize 6M -g 60
  -f segment -segment_time 300 -reset_timestamps 1 -segment_start_number 1
  -segment_format_options movflags=+frag_keyframe+empty_moov+default_base_moof
  -segment_list pipe:1 -segment_list_type flat
  "<recording>/<date>_<app-slug>_<HHMMSS>_chunk_%03d.mp4"
```

- Pass the arguments to `spawn` as an array; line breaks above are for readability only.
- Scaling happens inside `gfxcapture` on the GPU. `-g 60` places a keyframe (and saved fragment) every 2 s at 30 FPS (use `-g 120` for 60 FPS).

### Encoder Selection

| Order | Encoder | Change to the command |
| :--- | :--- | :--- |
| 1 | `h264_nvenc` | None |
| 2 | `h264_amf` | Replace `-preset p4` with AMF settings |
| 3 | `h264_qsv` | Likely needs `hwmap=derive_device=qsv`; confirm in Phase 0 |
| 4 | `libx264 -preset ultrafast -threads 2` | Add `hwdownload,format=bgra,format=yuv420p`. Off by default |

- Probe each encoder with a real 2 s encode (`gfxcapture=monitor_idx=0` to `-f null -`), not by reading the encoder list.
- Cache the result. Probe again after a driver change or a failed start.
- Set FFmpeg to below-normal priority.

**Fallback capture:** If a game cannot be window-captured, allow `ddagrab` for that game only. It records the whole monitor, including pop-ups, so stop it the moment focus is lost.

---

## 4. Watcher

- Call Win32 directly (for example with `koffi`) instead of PowerShell: `GetForegroundWindow`, `GetWindowThreadProcessId`, `QueryFullProcessImageNameW`.
- Poll every 2 s. Pass the window handle (`HWND`) to FFmpeg.
- Match on executable name, then install folder.
- **Block launchers** (Riot Client, Steam, Epic) even when they sit inside a whitelisted folder. Their login screens must never be recorded.
- Start after two matching checks. After focus loss, wait 20 s before stopping.

### Keeping FFmpeg Healthy
- Stop by writing `q` to stdin. Kill only if it has not exited after 5 s.
- If it exits while the game is still running, restart with a new timestamp. After 3 failures in 5 minutes, stop and report.
- While the game is focused, treat a file that stops growing for 10 s as a failure.
- If encoding speed (from `-progress pipe:2`) stays below `1.0x` for 15 s, log it and use a lower profile next session. Settings do not change mid-session.
- Stop cleanly on app quit and Windows shutdown.

---

## 5. Chunks and Disk

- A name printed on `-segment_list` means that chunk is closed. Move it to `pending_upload/`, then write its JSON. The uploader only takes clips that have JSON.
- On startup, check leftover files with `ffprobe` and recover the playable ones.
- Ensure `<app-slug>` uses hyphens `-` (not `_`) so the existing fallback filename parser in `electron/main.cjs` parses `<date>_<app-slug>_<HHMMSS>_chunk_%03d.mp4` cleanly.
- JSON fields: `gameName`, `gameId`, `sessionId`, `startedAt`, `durationSec`, `encoderUsed`, `fps`, `resolution`, `bitrateKbps`, `avgCpuPct`, `sha256`.
- At `maxBufferGb`, delete uploaded clips, oldest first. If still full, **stop recording and alert staff**.
- Also stop if free disk drops below 10 GB.

---

## 6. Upload

- One resumable upload at a time (multipart or TUS), paused while a game is focused.
- Mark a clip uploaded only after the server confirms size and checksum.
- The server issues short-lived upload URLs. No storage keys inside the app.

**Capacity check** for 50 PCs at 8 hours of play per day:

| Bitrate | Per PC per hour | All PCs per day | Nonstop upload needed |
| :--- | :--- | :--- | :--- |
| 3 Mbps | 1.35 GB | 540 GB | 50 Mbps |
| 5 Mbps | 2.25 GB | 900 GB | 83 Mbps |
| 8 Mbps | 3.6 GB | 1.44 TB | 133 Mbps |

If the PCs share a line that cannot sustain this, lower the quality or record less.

---

## 7. Consent, Privacy and Anti-Cheat

- Player consent is collected offline on paper at the cyber-cafe desk before play; no in-app player consent gate blocks recording.
- Show a tray / edge indicator while recording, give a stop button, and put a sign at the desk.
- Under-18 players: record only with offline verified parental consent.
- Publish how long clips are kept and how a player can ask for deletion.
- Review against India's DPDP Act before cafe rollout.
- Nothing is injected into games. That lowers anti-cheat risk but does not remove it, so test every title on a spare account.
- Code-sign the app.

---

## 8. UI and Settings

- Sync `resolution`, `fps`, `chunkMinutes`, `maxBufferGb`, and `selected_apps` to the main process over IPC.
- Replace `throttleWhileGaming` with **"Pause uploads while gaming"** (on by default).
- Home page: system and recorder CPU, recording status, encoder, pending upload size, last error.
- Keep a manual **Test Record / Stop** button.

---

## 9. Build Order

| Phase | Work | Done when |
| :--- | :--- | :--- |
| 0 | Run the commands by hand on the weakest cafe PC, plus one NVIDIA, AMD and Intel-only PC | Every gate below passes |
| 1 | `recorder.cjs`: probe, record, stop, restart | Forced failures leave playable files |
| 2 | Watcher, consent, buffer, upload, UI | One full session works end to end |
| 3 | Audio through a native WASAPI helper, per-game capture preferred | Audio stays in sync and FPS gates pass |
| 4 | macOS: ScreenCaptureKit helper, `h264_videotoolbox`, `lsappinfo` watcher, Screen Recording permission check | Its own version of the Phase 0 gates |

Rollout: 2 PCs, then 5, then all. Stop if any gate fails.

---

## 10. Gates and Tests

### Phase 0 Gates
Run the same scene 3 times with recording off and on, measured with PresentMon or CapFrameX:
- [ ] Average FPS drops 3% or less
- [ ] 1% low FPS drops 5% or less
- [ ] Each target game captures correctly in fullscreen and borderless
- [ ] Alt-Tab and minimize do not break the file
- [ ] No anti-cheat warnings
- [ ] Recorder CPU is logged in every run (target 1% to 4%, not yet measured)
- [ ] Clips survive reboot (check for reboot-restore or diskless software, which can wipe the buffer)
- [ ] Note whether Windows draws a yellow capture border (removing it has OS and permission requirements)

### Failure Tests (Phases 1 and 2)
- Kill FFmpeg, kill the app, cut power, fill the disk, drop network mid-upload, change resolution, trigger a UAC prompt.

### Build Check
- `npm run build` (`tsc --noEmit && vite build`) passes cleanly.

---

## 11. Already Tested

On Linux with FFmpeg 6.1.1 and `libx264` (6 s chunks, force-killed at 11 s):

| Setting | First chunk | Chunk being written |
| :--- | :--- | :--- |
| Normal MP4 | Playable | Unreadable |
| Fragmented MP4 | Playable | Playable, 94 frames (~3 of 5 s) |
| Normal MP4, stopped with `q` | Playable | Playable |

*(Format crash-safety only; `gfxcapture`, GPU encoding, and FPS impact await Phase 0 on Windows.)*
