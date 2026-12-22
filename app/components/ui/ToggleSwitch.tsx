import { motion } from "framer-motion";

interface ToggleSwitchProps {
  checked: boolean;
  onChange: () => void;
  ariaLabel?: string;
  disabled?: boolean;
}

export function ToggleSwitch({
  checked,
  onChange,
  ariaLabel,
  disabled = false,
}: ToggleSwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation();
        if (!disabled) onChange();
      }}
      className={`group relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border p-0.5 transition-colors duration-200 outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--pt-accent)] ${
        disabled ? "cursor-not-allowed opacity-50" : "cursor-pointer"
      } ${
        checked
          ? "border-[color:var(--pt-accent)] bg-[color:var(--pt-accent)] shadow-[0_2px_10px_-2px_color-mix(in_srgb,var(--pt-accent)_55%,transparent)]"
          : "border-[color:var(--pt-border-strong)] bg-[var(--pt-panel)] hover:border-[color:var(--pt-text-muted)]"
      }`}
    >
      <motion.span
        layout
        transition={{
          type: "spring",
          stiffness: 520,
          damping: 34,
          mass: 0.7,
        }}
        className={`pointer-events-none block size-4.5 rounded-full shadow-sm ${
          checked
            ? "ml-auto bg-white"
            : "mr-auto bg-[color:var(--pt-text-muted)] group-hover:bg-[color:var(--pt-text)]"
        }`}
      />
    </button>
  );
}
