import { useState } from "react";
import { motion } from "framer-motion";
import { PixelLoader } from "@/components/loading/PixelLoader";

interface PlayTracePreloaderProps {
  onDone?: () => void;
}

export function PlayTracePreloader({ onDone }: PlayTracePreloaderProps) {
  const [fading, setFading] = useState(false);

  const handleDone = () => {
    if (fading) return;
    setFading(true);
    window.setTimeout(() => {
      onDone?.();
    }, 320);
  };

  return (
    <div
      onClick={handleDone}
      style={{ WebkitAppRegion: "drag" } as React.CSSProperties}
      className={`fixed inset-0 z-[100] flex flex-col items-center justify-center gap-6 bg-black transition-opacity duration-300 ease-out ${
        fading ? "pointer-events-none opacity-0" : "opacity-100"
      }`}
      aria-label="Loading PlayTrace"
    >
      <div style={{ WebkitAppRegion: "no-drag" } as React.CSSProperties}>
        <PixelLoader onBuilt={handleDone} />
      </div>

      <motion.p
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, delay: 0.2, ease: [0.22, 1, 0.36, 1] }}
        className="text-xs font-medium tracking-[0.26em] uppercase text-zinc-400"
      >
        Initializing PlayTrace
      </motion.p>
    </div>
  );
}
