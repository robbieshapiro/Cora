"use client";
import type { Dashboard } from "@/lib/derive";
import { useCora } from "@/lib/store";
import { formatClock } from "@/lib/time";
import { formatVolume, type Units } from "@/lib/units";
import { AdjustFeedButton, DiaperButtons, FeedNowButton, type Tone } from "./LogButtons";
import { LastFed } from "./NextFeedCard";
import { UndoToast } from "./UndoToast";
import { cx } from "./ui";

const STATE = {
  night: { none: "text-ember-dim", upcoming: "text-ember", due: "text-[#d08a2c]", overdue: "text-[#b9503c]" },
  day: { none: "text-muted", upcoming: "text-accent-strong", due: "text-amber", overdue: "text-red" },
} as const;

/** Big, glanceable next-feed clock with labeled log buttons. Amber at night. */
export function ClockView({
  d,
  units,
  tone,
  shift,
  onDashboard,
}: {
  d: Dashboard;
  units: Units;
  tone: Tone;
  shift: { x: number; y: number };
  onDashboard: () => void;
}) {
  const { sync } = useCora();
  const clock = d.dueAt ? formatClock(d.dueAt) : null;
  const night = tone === "night";
  const days = d.supply.totalDays;
  const dim = night ? "text-ember-dim" : "text-muted";
  return (
    <main
      className={cx(
        "relative flex h-dvh flex-col px-10 pb-8 pt-[max(1.5rem,env(safe-area-inset-top))] transition-transform duration-[2000ms]",
        night ? "bg-night text-ember" : "bg-bg text-ink",
      )}
      style={{ transform: `translate(${shift.x}px, ${shift.y}px)` }}
    >
      <header className="flex items-center justify-between">
        <div className={cx("flex items-center gap-3 text-xl", dim)}>
          <span
            className={cx("h-2.5 w-2.5 rounded-full", sync === "error" ? "bg-[#b9503c]" : sync === "synced" ? (night ? "bg-ember-dim" : "bg-green") : "bg-amber")}
          />
          {`${d.wet} wet · ${d.dirty} dirty${days != null ? ` · ${days.toFixed(1)}d supply` : ""}`}
        </div>
        <button
          type="button"
          onClick={onDashboard}
          className={cx(
            "pressable flex h-12 items-center gap-2 rounded-full px-5 text-lg font-semibold",
            night ? "bg-[#221509] text-ember" : "bg-card text-ink shadow-card",
          )}
        >
          <GridIcon /> Dashboard
        </button>
      </header>

      <div className="flex flex-1 flex-col items-center justify-center">
        <div className={cx("text-xl font-semibold uppercase tracking-[0.14em]", dim)}>Next feed</div>
        <div className="flex items-baseline gap-4">
          <span className="tabular font-semibold leading-none tracking-[-0.04em]" style={{ fontSize: "clamp(120px, 16vw, 210px)", fontFamily: "var(--font-display)" }}>
            {clock ? clock.time : "--:--"}
          </span>
          {clock && <span className={cx("text-5xl font-semibold", dim)}>{clock.ampm}</span>}
        </div>
        <div className={cx("mt-2 text-4xl font-semibold", STATE[tone][d.status.state])}>{d.status.label}</div>
        <div className={cx("mt-2 flex gap-6 text-2xl", dim)}>
          <span>Target {formatVolume(d.suggestion?.fromMl ?? d.targetMl, units)}</span>
          <LastFed d={d} units={units} className={night ? "!text-ember-dim [&_span]:!text-ember" : ""} />
        </div>
      </div>

      <div className="mx-auto grid w-full max-w-4xl grid-cols-[1.4fr_1fr] gap-3">
        <FeedNowButton tone={tone} className="row-span-2 h-auto" />
        <AdjustFeedButton tone={tone} label="Change amount or time" className="h-16 text-lg" />
        <DiaperButtons tone={tone} btn="h-16 text-lg" details={false} />
      </div>
      <UndoToast className="bottom-44" />
    </main>
  );
}

function GridIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-5 w-5" aria-hidden>
      <rect x="4" y="4" width="7" height="7" rx="1.5" />
      <rect x="13" y="4" width="7" height="7" rx="1.5" />
      <rect x="4" y="13" width="7" height="7" rx="1.5" />
      <rect x="13" y="13" width="7" height="7" rx="1.5" />
    </svg>
  );
}

export function ClockIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="h-5 w-5" aria-hidden>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </svg>
  );
}
