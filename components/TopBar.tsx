"use client";
import { useCora } from "@/lib/store";
import { formatAge, formatClock } from "@/lib/time";
import { ClockIcon } from "./ClockView";
import { NavButtons } from "./TabBar";
import { SyncDot } from "./ui";

export function TopBar({ now, variant, onClock }: { now: Date; variant: "ipad" | "phone"; onClock?: () => void }) {
  const { baby, sync, pending } = useCora();
  const clock = formatClock(now);
  if (!baby) return null;

  if (variant === "phone") {
    return (
      <header className="flex items-center justify-between px-1">
        <div>
          <h1 className="text-[28px] font-bold leading-tight tracking-tight">{baby.name}</h1>
          <div className="text-[15px] text-muted">{formatAge(baby.birth_date, now)}</div>
        </div>
        <div className="flex items-center gap-3">
          <SyncDot state={sync} />
          {pending > 0 && <span className="text-xs text-muted">{pending} queued</span>}
        </div>
      </header>
    );
  }

  return (
    <header className="flex items-center gap-4 px-1 pt-3">
      <div className="min-w-0">
        <span className="text-3xl font-bold tracking-tight">{baby.name}</span>
        <span className="ml-3 text-xl text-muted">{formatAge(baby.birth_date, now)}</span>
      </div>
      <div className="tabular ml-2 text-3xl font-semibold tracking-tight">
        {clock.time} <span className="text-xl text-muted">{clock.ampm}</span>
      </div>
      <div className="ml-auto flex items-center gap-2 text-sm text-muted">
        {pending > 0 && <span>{pending} queued</span>}
        {sync === "offline" && <span>Offline</span>}
        <SyncDot state={sync} />
      </div>
      <NavButtons />
      <button
        type="button"
        onClick={onClock}
        className="pressable flex h-12 items-center gap-2 rounded-full bg-ink px-5 text-[16px] font-semibold text-bg shadow-card"
      >
        <ClockIcon /> Clock view
      </button>
    </header>
  );
}

export function GearIcon({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={className}>
      <path d="M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z" />
      <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z" />
    </svg>
  );
}
