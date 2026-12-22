"use client";

import {
  useEffect,
  useRef,
  useState,
  type AnchorHTMLAttributes,
  type ButtonHTMLAttributes,
  type CSSProperties,
  type PointerEvent,
} from "react";
import { ArrowRight, Loader2 } from "lucide-react";

const COMPACT_LAYOUT_BREAKPOINT = 1280;
const DEFAULT_ANIMATION_MS = 450;

export interface ArrowFillButtonOwnProps {
  btnText?: string;
  href?: string;
  className?: string;
  bgColor?: string;
  borderColor?: string;
  textColor?: string;
  fillBgColor?: string;
  fillTextColor?: string;
  hoverFillBgColor?: string;
  hoverFillTextColor?: string;
  arrowColor?: string;
  hoverArrowColor?: string;
  animationDuration?: number;
  fullWidth?: boolean;
  loading?: boolean;
  disabled?: boolean;
}

type ButtonVariantProps = ArrowFillButtonOwnProps &
  Omit<ButtonHTMLAttributes<HTMLButtonElement>, keyof ArrowFillButtonOwnProps> & {
    href?: undefined;
  };

type AnchorVariantProps = ArrowFillButtonOwnProps &
  Omit<AnchorHTMLAttributes<HTMLAnchorElement>, keyof ArrowFillButtonOwnProps> & {
    href: string;
  };

export type ArrowFillButtonProps = ButtonVariantProps | AnchorVariantProps;

export function ArrowFillButton({
  btnText = "Continue",
  href,
  className = "",
  bgColor = "#ff6a00",
  borderColor,
  textColor = "#ffffff",
  fillBgColor = "#ffffff",
  fillTextColor = "#ff6a00",
  hoverFillBgColor = "#ffffff",
  hoverFillTextColor = "#ff6a00",
  arrowColor,
  hoverArrowColor,
  animationDuration = DEFAULT_ANIMATION_MS,
  fullWidth = false,
  loading = false,
  disabled = false,
  ...rest
}: ArrowFillButtonProps) {
  const [isReady, setIsReady] = useState(false);
  const [isCompactLayout, setIsCompactLayout] = useState(false);
  const [isPressed, setIsPressed] = useState(false);
  const releaseTimeoutRef = useRef<number | null>(null);

  const isDisabled = disabled || loading;

  const usesUtilityBackground =
    className.includes("bg-") ||
    className.includes("from-") ||
    className.includes("via-") ||
    className.includes("to-");

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      setIsReady(true);
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    const mediaQuery = window.matchMedia(
      `(max-width: ${COMPACT_LAYOUT_BREAKPOINT - 1}px)`,
    );

    const syncCompactLayout = (event: MediaQueryList | MediaQueryListEvent) => {
      setIsCompactLayout(event.matches);
      if (!event.matches) {
        setIsPressed(false);
      }
    };

    syncCompactLayout(mediaQuery);
    mediaQuery.addEventListener("change", syncCompactLayout);
    return () => mediaQuery.removeEventListener("change", syncCompactLayout);
  }, []);

  useEffect(() => {
    return () => {
      if (releaseTimeoutRef.current) {
        window.clearTimeout(releaseTimeoutRef.current);
      }
    };
  }, []);

  const clearPressedState = () => {
    if (releaseTimeoutRef.current) {
      window.clearTimeout(releaseTimeoutRef.current);
    }
    releaseTimeoutRef.current = window.setTimeout(() => {
      setIsPressed(false);
      releaseTimeoutRef.current = null;
    }, animationDuration);
  };

  const handlePointerDown = (
    event: PointerEvent<HTMLButtonElement | HTMLAnchorElement>,
  ) => {
    if (isDisabled || !isCompactLayout || event.pointerType === "mouse") {
      return;
    }
    if (releaseTimeoutRef.current) {
      window.clearTimeout(releaseTimeoutRef.current);
      releaseTimeoutRef.current = null;
    }
    setIsPressed(true);
  };

  const handlePointerRelease = (
    event: PointerEvent<HTMLButtonElement | HTMLAnchorElement>,
  ) => {
    if (!isCompactLayout || event.pointerType === "mouse") {
      return;
    }
    clearPressedState();
  };

  const isWhiteBg = /^#fff(fff)?$/i.test(bgColor.trim());
  const resolvedBorderColor =
    borderColor ?? (isWhiteBg ? "rgba(24, 24, 27, 0.2)" : bgColor);

  const sharedClasses = `group relative inline-flex h-11 ${
    fullWidth ? "w-full" : "w-fit min-w-fit"
  } items-center justify-center overflow-hidden rounded-full border border-(--btn-border) transition-colors duration-300 hover:border-(--btn-fill-bg-hover) px-6 pr-13 whitespace-nowrap text-[14px] font-semibold leading-none [text-rendering:geometricPrecision] [--icon-circle:2.15rem] [--icon-right:0.3rem] [--circle-inset-y:calc((100%-var(--icon-circle))/2)] ${
    usesUtilityBackground ? "" : "bg-(--btn-bg)"
  } ${isWhiteBg ? "shadow-[0_1px_3px_rgba(0,0,0,0.08)]" : ""} text-(--btn-text) ${
    isDisabled ? "cursor-not-allowed opacity-65" : "cursor-pointer"
  } ${className}`;

  const sharedStyle = {
    "--btn-bg": bgColor,
    "--btn-border": resolvedBorderColor,
    "--btn-text": textColor,
    "--btn-fill-bg": fillBgColor,
    "--btn-fill-text": fillTextColor,
    "--btn-fill-bg-hover": hoverFillBgColor,
    "--btn-fill-text-hover": hoverFillTextColor,
    "--btn-arrow": arrowColor || fillTextColor,
    "--btn-arrow-hover": hoverArrowColor || hoverFillTextColor,
    "--btn-dur": `${animationDuration}ms`,
    visibility: isReady ? "visible" : "hidden",
  } as CSSProperties & Record<string, string | number>;

  const innerContent = (
    <>
      <span className="relative z-1 pb-px">{btnText}</span>

      <div
        aria-hidden="true"
        style={{ transitionDuration: "var(--btn-dur)" }}
        className={`pointer-events-none absolute z-2 rounded-full bg-(--btn-fill-bg) inset-[var(--circle-inset-y)_var(--icon-right)_var(--circle-inset-y)_calc(100%-var(--icon-right)-var(--icon-circle))] ${
          isReady && !isDisabled
            ? "transition-all ease-[cubic-bezier(0.785,0.135,0.15,0.86)] motion-reduce:transition-none group-hover:bg-(--btn-fill-bg-hover) group-hover:inset-0 group-data-[pressed=true]:bg-(--btn-fill-bg-hover) group-data-[pressed=true]:inset-0"
            : ""
        }`}
      />

      <div
        aria-hidden="true"
        style={{ transitionDuration: "var(--btn-dur)" }}
        className={`pointer-events-none absolute inset-0 z-2 flex items-center justify-center px-6 pr-13 text-(--btn-fill-text) [clip-path:inset(var(--circle-inset-y)_var(--icon-right)_var(--circle-inset-y)_calc(100%-var(--icon-right)-var(--icon-circle)))] ${
          isReady && !isDisabled
            ? "transition-all ease-[cubic-bezier(0.785,0.135,0.15,0.86)] motion-reduce:transition-none group-hover:text-(--btn-fill-text-hover) group-hover:[clip-path:inset(0_0_0_0)] group-data-[pressed=true]:text-(--btn-fill-text-hover) group-data-[pressed=true]:[clip-path:inset(0_0_0_0)]"
            : ""
        }`}
      >
        <span className="relative z-1 pb-px whitespace-nowrap">{btnText}</span>
      </div>

      <span
        aria-hidden="true"
        style={{
          transitionDuration: "var(--btn-dur)",
          WebkitMaskImage: "-webkit-radial-gradient(white, black)",
          maskImage: "radial-gradient(white, black)",
        }}
        className={`pointer-events-none absolute right-[var(--icon-right)] top-1/2 z-3 inline-flex h-[var(--icon-circle)] w-[var(--icon-circle)] shrink-0 -translate-y-1/2 items-center justify-center overflow-hidden rounded-full bg-(--btn-fill-bg) text-(--btn-arrow) ${
          isReady && !isDisabled
            ? "transition-colors ease-[cubic-bezier(0.785,0.135,0.15,0.86)] motion-reduce:transition-none group-hover:bg-(--btn-fill-bg-hover) group-hover:text-(--btn-arrow-hover) group-data-[pressed=true]:bg-(--btn-fill-bg-hover) group-data-[pressed=true]:text-(--btn-arrow-hover)"
            : ""
        }`}
      >
        {loading ? (
          <Loader2 className="size-4 animate-spin text-current" />
        ) : (
          <>
            <ArrowRight
              style={{ transitionDuration: "var(--btn-dur)" }}
              className={`absolute left-1/2 top-1/2 size-4 translate-x-[-170%] -translate-y-1/2 origin-center scale-0 text-current ${
                isReady && !isDisabled
                  ? "transition-transform ease-[cubic-bezier(0.785,0.135,0.15,0.86)] motion-reduce:transition-none group-hover:-translate-x-1/2 group-hover:-translate-y-1/2 group-hover:scale-100 group-data-[pressed=true]:-translate-x-1/2 group-data-[pressed=true]:-translate-y-1/2 group-data-[pressed=true]:scale-100"
                  : ""
              }`}
              strokeWidth={2}
            />
            <ArrowRight
              style={{ transitionDuration: "var(--btn-dur)" }}
              className={`absolute left-1/2 top-1/2 size-4 -translate-x-1/2 -translate-y-1/2 origin-center text-current ${
                isReady && !isDisabled
                  ? "transition-transform ease-[cubic-bezier(0.785,0.135,0.15,0.86)] motion-reduce:transition-none group-hover:translate-x-[70%] group-hover:-translate-y-1/2 group-hover:scale-0 group-data-[pressed=true]:translate-x-[70%] group-data-[pressed=true]:-translate-y-1/2 group-data-[pressed=true]:scale-0"
                  : ""
              }`}
              strokeWidth={2}
            />
          </>
        )}
      </span>
    </>
  );

  if (href !== undefined) {
    const anchorRest = rest as AnchorHTMLAttributes<HTMLAnchorElement>;
    return (
      <a
        href={href}
        {...anchorRest}
        data-pressed={isPressed ? "true" : "false"}
        onPointerDown={(e) => {
          anchorRest.onPointerDown?.(e);
          handlePointerDown(e);
        }}
        onPointerUp={(e) => {
          anchorRest.onPointerUp?.(e);
          handlePointerRelease(e);
        }}
        onPointerCancel={(e) => {
          anchorRest.onPointerCancel?.(e);
          handlePointerRelease(e);
        }}
        className={sharedClasses}
        style={sharedStyle}
      >
        {innerContent}
      </a>
    );
  }

  const buttonRest = rest as ButtonHTMLAttributes<HTMLButtonElement>;
  return (
    <button
      type={buttonRest.type ?? "button"}
      disabled={isDisabled}
      {...buttonRest}
      data-pressed={isPressed ? "true" : "false"}
      onPointerDown={(e) => {
        buttonRest.onPointerDown?.(e);
        handlePointerDown(e);
      }}
      onPointerUp={(e) => {
        buttonRest.onPointerUp?.(e);
        handlePointerRelease(e);
      }}
      onPointerCancel={(e) => {
        buttonRest.onPointerCancel?.(e);
        handlePointerRelease(e);
      }}
      className={sharedClasses}
      style={sharedStyle}
    >
      {innerContent}
    </button>
  );
}

export default ArrowFillButton;
