"use client";
import type { Dashboard } from "@/lib/derive";
import { formatClock, formatTime } from "@/lib/time";
import { formatVolume, type Units } from "@/lib/units";
import { AdjustFeedButton, FeedNowButton } from "./LogButtons";
import { cx } from "./ui";

const STATE_TEXT = {
  none: "text-muted",
  upcoming: "text-accent-strong",
  due: "text-amber",
  overdue: "text-red",
} as const;

const STATE_RING = {
  none: "",
  upcoming: "",
  due: "ring-4 ring-amber/40",
  overdue: "ring-4 ring-red/40",
} as const;

export function NextFeedCard({ d, units, variant }: { d: Dashboard; units: Units; variant: "ipad" | "phone" }) {
  const clock = d.dueAt ? formatClock(d.dueAt) : null;
  const st = d.status.state;

  if (variant === "phone") {
    return (
      <section className={cx("card p-6 transition-shadow", STATE_RING[st])}>
        <div className="text-[13px] font-semibold uppercase tracking-wider text-muted">Next feed</div>
        <div className="mt-1 flex items-baseline gap-2">
          <span className="tabular text-[64px] leading-none font-semibold tracking-tight" style={{ fontFamily: "var(--font-display)" }}>
            {clock ? clock.time : "--:--"}
          </span>
          {clock && <span className="text-2xl font-semibold text-muted">{clock.ampm}</span>}
        </div>
        <div className={cx("mt-2 text-xl font-semibold", STATE_TEXT[st])}>{d.status.label}</div>
        <div className="mt-1 text-[15px] text-muted">Target {formatVolume(targetOf(d), units)}</div>
        <LastFed d={d} units={units} className="mt-3 border-t border-line pt-3 text-[15px]" />
      </section>
    );
  }

  return (
    <section className={cx("card flex h-full flex-col justify-between p-10 transition-shadow", STATE_RING[st])}>
      <div>
        <div className="text-lg font-semibold uppercase tracking-[0.12em] text-muted">Next feed</div>
        <div className="mt-2 flex items-baseline gap-4">
          <span
            className="tabular leading-[0.9] font-semibold tracking-[-0.04em]"
            style={{ fontFamily: "var(--font-display)", fontSize: "clamp(120px, 15vw, 200px)" }}
          >
            {clock ? clock.time : "--:--"}
          </span>
          {clock && <span className="text-5xl font-semibold text-muted">{clock.ampm}</span>}
        </div>
        <div className={cx("mt-4 text-5xl font-semibold tracking-tight", STATE_TEXT[st])}>{d.status.label}</div>
        <div className="mt-3 text-3xl text-muted">
          Target <span className="font-semibold text-ink">{formatVolume(targetOf(d), units)}</span>
        </div>
        <LastFed d={d} units={units} className="mt-3 text-2xl" />
      </div>
      <div className="mt-6 space-y-3">
        <FeedNowButton className="w-full" />
        <AdjustFeedButton className="h-14 w-full text-xl" />
      </div>
    </section>
  );
}

function targetOf(d: Dashboard) {
  return d.suggestion?.fromMl ?? d.targetMl;
}

export function LastFed({ d, units, className }: { d: Dashboard; units: Units; className?: string }) {
  const last = d.sessions[d.sessions.length - 1];
  if (!last) return <div className={cx("text-muted", className)}>No feeds logged yet</div>;
  return (
    <div className={cx("text-muted", className)}>
      Last fed <span className="font-semibold text-ink">{formatTime(last.start)}</span>
      {" · "}
      <span className="font-semibold text-ink">{last.hasVolume ? formatVolume(last.volumeMl, units) : "nursed"}</span>
    </div>
  );
}
