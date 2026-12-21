import { useEffect, useRef } from "react";

// 4x4 Bayer ordered dithering matrix normalized to [0, 1)
const BAYER_4X4 = [
  0 / 16,
  8 / 16,
  2 / 16,
  10 / 16,
  12 / 16,
  4 / 16,
  14 / 16,
  6 / 16,
  3 / 16,
  11 / 16,
  1 / 16,
  9 / 16,
  15 / 16,
  7 / 16,
  13 / 16,
  5 / 16,
];

const FRAME_INTERVAL_MS = 120; // ~8.3 fps gentle drift; keeps Electron Renderer near ~1-3% CPU
const PIXEL_SIZE = 5;

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

export function GrainyOrangeBackdrop() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) return;

    const prefersReducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;

    let cols = 0;
    let rows = 0;
    let imageData: ImageData | null = null;
    let timerId = 0;
    let rafId = 0;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const w = Math.max(1, Math.floor(rect.width));
      const h = Math.max(1, Math.floor(rect.height));
      cols = Math.max(1, Math.ceil(w / PIXEL_SIZE));
      rows = Math.max(1, Math.ceil(h / PIXEL_SIZE));
      canvas.width = cols;
      canvas.height = rows;
      imageData = ctx.createImageData(cols, rows);
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    const start = performance.now();
    const bg = { r: 5, g: 5, b: 6 };
    const accent = { r: 255, g: 106, b: 0 };

    const drawFrame = (now: number) => {
      if (!imageData) return;
      const t = prefersReducedMotion ? 0 : (now - start) * 0.00055;
      const data = imageData.data;

      for (let y = 0; y < rows; y++) {
        const ny = y / rows;
        const bayerRow = (y & 3) * 4;
        for (let x = 0; x < cols; x++) {
          const nx = x / cols;

          const warp1 = Math.sin(ny * 3.1 - nx * 1.9 + t) * 0.085;
          const dx1 = (nx + 0.06) * 1.25 + warp1;
          const dy1 = (ny - 0.92) * 0.82;
          const d1 = Math.sqrt(dx1 * dx1 + dy1 * dy1);
          const glow1 = 1 - smoothstep(0.16, 0.74, d1);

          const warp2 = Math.cos(nx * 2.7 + ny * 2.1 - t * 0.85) * 0.075;
          const dx2 = (nx - 1.05) * 1.32 + warp2;
          const dy2 = (ny - 0.14) * 0.85;
          const d2 = Math.sqrt(dx2 * dx2 + dy2 * dy2);
          const glow2 = 1 - smoothstep(0.15, 0.7, d2);

          const wave =
            Math.sin(nx * 4.0 + t) * Math.cos(ny * 3.5 - t * 0.8) * 0.08;

          const intensity = clamp01(glow1 * 0.96 + glow2 * 0.92 + wave);
          const on = intensity > BAYER_4X4[bayerRow + (x & 3)];

          const idx = (y * cols + x) * 4;
          if (on) {
            const glow = clamp01(intensity * 1.15) * 0.95;
            data[idx] = Math.round(bg.r + glow * (accent.r - bg.r));
            data[idx + 1] = Math.round(bg.g + glow * (accent.g - bg.g));
            data[idx + 2] = Math.round(bg.b + glow * (accent.b - bg.b));
            data[idx + 3] = 255;
          } else {
            data[idx] = bg.r;
            data[idx + 1] = bg.g;
            data[idx + 2] = bg.b;
            data[idx + 3] = 255;
          }
        }
      }

      ctx.putImageData(imageData, 0, 0);
    };

    const scheduleNext = () => {
      if (prefersReducedMotion || document.hidden) return;
      timerId = window.setTimeout(() => {
        rafId = requestAnimationFrame((now) => {
          drawFrame(now);
          scheduleNext();
        });
      }, FRAME_INTERVAL_MS);
    };

    const onVisibility = () => {
      window.clearTimeout(timerId);
      cancelAnimationFrame(rafId);
      if (!document.hidden) {
        drawFrame(performance.now());
        scheduleNext();
      }
    };

    drawFrame(performance.now());
    scheduleNext();
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      window.clearTimeout(timerId);
      cancelAnimationFrame(rafId);
      document.removeEventListener("visibilitychange", onVisibility);
      ro.disconnect();
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 h-full w-full [image-rendering:pixelated]"
    />
  );
}
