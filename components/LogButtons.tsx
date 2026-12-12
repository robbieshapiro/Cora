"use client";
import { useCora } from "@/lib/store";
import { useSheets } from "./Sheets";
import { useQuickFeed } from "./useQuickFeed";
import { cx } from "./ui";

export type Tone = "day" | "night";

/** One tap logs the default feed right now. The sublabel says exactly what gets saved. */
export function FeedNowButton({ tone = "day", size = "lg", className }: { tone?: Tone; size?: "lg" | "md"; className?: string }) {
  const q = useQuickFeed();
  return (
    <button
      type="button"
      onClick={() => {
        navigator.vibrate?.(10);
        q.log();
      }}
      className={cx(
        "pressable flex flex-col items-center justify-center rounded-[28px] px-4 text-center shadow-card",
        tone === "night" ? "bg-[#3a2410] text-ember" : "bg-accent text-accent-ink",
        size === "lg" ? "h-32 gap-1" : "h-[68px] gap-0.5 rounded-2xl",
        className,
      )}
    >
      <span className={cx("flex items-center gap-2 font-bold tracking-tight", size === "lg" ? "text-5xl" : "text-xl")}>
        <BottleIcon className={size === "lg" ? "h-10 w-10" : "h-6 w-6"} />
        Log feed now
      </span>
      <span className={cx("font-medium opacity-85", size === "lg" ? "text-2xl" : "text-[14px]")}>{q.summary}</span>
    </button>
  );
}

/** Opens the full feed form to change amount, type or time. */
export function AdjustFeedButton({ tone = "day", label = "Change amount or time", className }: { tone?: Tone; label?: string; className?: string }) {
  const { open } = useSheets();
  return (
    <button
      type="button"
      onClick={() => open("fed")}
      className={cx(
        "pressable flex items-center justify-center gap-2 rounded-2xl font-semibold",
        tone === "night" ? "bg-[#221509] text-ember" : "bg-accent-soft text-accent-strong",
        className,
      )}
    >
      <PencilIcon className="h-5 w-5" />
      {label}
    </button>
  );
}

/** Wet / Dirty one-tap buttons plus a visible way to add details. */
export function DiaperButtons({ tone = "day", className, btn, details = true }: { tone?: Tone; className?: string; btn?: string; details?: boolean }) {
  const { logDiaper } = useCora();
  const { open } = useSheets();
  const base = cx(
    "pressable flex items-center justify-center gap-2 rounded-2xl font-semibold",
    tone === "night" ? "bg-[#221509] text-ember" : "bg-card-2 text-ink",
    btn,
  );
  return (
    <div className={cx("flex gap-2", className)}>
      <button type="button" className={cx(base, "flex-1")} onClick={() => logDiaper({ wet: true, dirty: false })}>
        <Drop color={tone === "night" ? "#8a7a5c" : "#7fa7c9"} /> Wet
      </button>
      <button type="button" className={cx(base, "flex-1")} onClick={() => logDiaper({ wet: false, dirty: true })}>
        <Drop color={tone === "night" ? "#8a6a4a" : "#a57c52"} /> Dirty
      </button>
      {details && (
        <button type="button" className={cx(base, "flex-1")} onClick={() => open("diaper")}>
          <PencilIcon className="h-4 w-4" /> Details
        </button>
      )}
    </div>
  );
}

export function Drop({ color, className = "h-5 w-5" }: { color: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden>
      <path d="M12 3.5c-3.2 4-6 7.4-6 10.6a6 6 0 0 0 12 0c0-3.2-2.8-6.6-6-10.6Z" fill={color} />
    </svg>
  );
}

export function BottleIcon({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <path d="M10 2h4M10.5 2v2.5L9 6h6l-1.5-1.5V2" />
      <rect x="7" y="6" width="10" height="16" rx="3" />
      <path d="M7 11h3M7 15h3" />
    </svg>
  );
}

export function PencilIcon({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4Z" />
    </svg>
  );
}
