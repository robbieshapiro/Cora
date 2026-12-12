"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { Dashboard } from "@/lib/derive";
import { useCora } from "@/lib/store";
import { useLongPress } from "@/lib/hooks";
import { formatRelativeDay, formatTime, timeAgo } from "@/lib/time";
import { formatVolume, type Units } from "@/lib/units";
import { useSheets } from "./Sheets";
import { cx } from "./ui";

function TileHeader({ children, right }: { children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between">
      <div className="text-[13px] font-semibold uppercase tracking-wider text-muted">{children}</div>
      {right}
    </div>
  );
}

const SOURCE_LABEL: Record<string, string> = { breast_milk: "BM", formula: "F", mixed: "BM+F", breast: "Nursed" };

export function FeedsTile({ d, units, size }: { d: Dashboard; units: Units; size: "ipad" | "phone" }) {
  const pct = Math.min(100, (d.todayMl / d.dailyTargetMl) * 100 || 0);
  return (
    <section className={cx("card", size === "ipad" ? "px-6 py-5" : "p-5")}>
      <TileHeader>Today&apos;s feeds</TileHeader>
      <div className="mt-2 flex items-baseline gap-2">
        <span className={cx("tabular font-semibold tracking-tight", size === "ipad" ? "text-4xl" : "text-3xl")}>
          {formatVolume(d.todayMl, units, { unit: false })}
        </span>
        <span className="text-lg text-muted">/ {formatVolume(d.dailyTargetMl, units)}</span>
        <span className="ml-auto text-sm text-muted">{d.today.length} feeds</span>
      </div>
      <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-card-2">
        <div className="h-full rounded-full bg-accent transition-[width] duration-700" style={{ width: `${pct}%` }} />
      </div>
      <ul className={cx("mt-3 space-y-0.5", size === "ipad" ? "text-lg" : "text-[15px]")}>
        {d.lastThree.map((s) => {
          const sources = [...new Set(s.feeds.map((f) => f.feed_source ?? ""))];
          const label = sources.length > 1 ? "BM+F" : SOURCE_LABEL[sources[0]] ?? "";
          return (
            <li key={s.start.toISOString()} className="flex items-center justify-between">
              <span className="tabular w-20 text-muted">{formatTime(s.start)}</span>
              <span className="tabular font-semibold">{s.hasVolume ? formatVolume(s.volumeMl, units) : "nursed"}</span>
              <span className="w-16 text-right text-sm text-muted">{label}</span>
            </li>
          );
        })}
        {!d.lastThree.length && <li className="text-muted">No feeds yet</li>}
      </ul>
    </section>
  );
}

export function DiaperTile({ d, size, now }: { d: Dashboard; size: "ipad" | "phone"; now: Date }) {
  const { logDiaper } = useCora();
  const { open } = useSheets();
  const wet = useLongPress(() => open("diaper"), () => logDiaper({ wet: true, dirty: false }));
  const dirty = useLongPress(() => open("diaper"), () => logDiaper({ wet: false, dirty: true }));
  const ipad = size === "ipad";
  return (
    <section className={cx("card", ipad ? "px-6 py-5" : "p-5")}>
      <TileHeader right={ipad ? <span className="text-xs text-muted">hold for details</span> : null}>Diapers today</TileHeader>
      <div className="mt-2 flex items-baseline gap-5">
        <span className={cx("tabular font-semibold", ipad ? "text-4xl" : "text-3xl")}>
          {d.wet} <span className="text-base font-medium text-muted">wet</span>
        </span>
        <span className={cx("tabular font-semibold", ipad ? "text-4xl" : "text-3xl")}>
          {d.dirty} <span className="text-base font-medium text-muted">dirty</span>
        </span>
      </div>
      <div className="mt-1 text-[15px] text-muted">
        {d.lastDirty ? `Last dirty ${timeAgo(d.lastDirty.start_at, now)}` : "No dirty diapers logged"}
      </div>
      {ipad && (
        <div className="mt-3 grid grid-cols-2 gap-3">
          <button {...wet} className="pressable h-16 rounded-2xl bg-accent-soft text-xl font-semibold text-accent-strong">
            Wet
          </button>
          <button {...dirty} className="pressable h-16 rounded-2xl bg-accent-soft text-xl font-semibold text-accent-strong">
            Dirty
          </button>
        </div>
      )}
    </section>
  );
}

const SUPPLY_TEXT = { green: "text-green", amber: "text-amber", red: "text-red" } as const;

export function StashTile({ d, units, size, now }: { d: Dashboard; units: Units; size: "ipad" | "phone"; now: Date }) {
  const { moveToFreezer, discardBatch } = useCora();
  const { open } = useSheets();
  const ipad = size === "ipad";
  const s = d.supply;
  const days = s.totalDays;
  const firstSoon = d.soon[0];
  const freezable = d.risk.batches.filter((b) => b.canFreeze);
  const expiredMl = d.expired.reduce((a, b) => a + b.remaining_ml, 0);

  return (
    <section className={cx("card", ipad ? "px-6 py-5" : "p-5")}>
      <div className="flex items-start gap-3">
      <Link href="/stash" className="block min-w-0 flex-1">
        <TileHeader right={<span className="text-sm font-medium text-accent-strong">Details ›</span>}>Milk stash</TileHeader>
        <div className="mt-1 flex items-baseline gap-2">
          <span className={cx("tabular font-semibold tracking-tight", ipad ? "text-4xl" : "text-3xl", SUPPLY_TEXT[s.color])}>
            {days == null ? formatVolume(s.usableMl, units) : days.toFixed(1)}
          </span>
          <span className="text-lg text-muted">{days == null ? "on hand" : "days of supply"}</span>
        </div>
        <div className="mt-1 text-[15px] text-muted">
          {days == null
            ? "No recent breast milk feeds"
            : `Fridge ${(s.fridgeDays ?? 0).toFixed(1)}d · Freezer ${(s.freezerDays ?? 0).toFixed(1)}d`}
          {d.rate.source === "fallback" && days != null && <span className="text-xs"> (est.)</span>}
        </div>
      </Link>
      {ipad && (
        <button
          type="button"
          onClick={() => open("pump")}
          className="pressable mt-5 h-16 shrink-0 rounded-2xl bg-accent-soft px-5 text-lg font-semibold text-accent-strong"
        >
          + Pump
        </button>
      )}
      </div>

      {firstSoon && (
        <div className="mt-3 rounded-2xl bg-amber-soft px-3 py-2 text-[15px]">
          <span className="font-semibold">Use first:</span> {formatVolume(firstSoon.remaining_ml, units)}{" "}
          {firstSoon.location === "thawed" ? "thawed" : "in fridge"} expires {formatRelativeDay(firstSoon.expires_at, now)}
          {d.soon.length > 1 && <span className="text-muted"> (+{d.soon.length - 1} more)</span>}
        </div>
      )}

      {d.risk.atRiskMl >= 14 && freezable.length > 0 && (
        <div className="mt-2 flex items-center justify-between gap-2 rounded-2xl bg-accent-soft px-3 py-2 text-[15px]">
          <span>~{formatVolume(d.risk.atRiskMl, units)} will expire before use.</span>
          <button
            type="button"
            className="pressable shrink-0 rounded-xl bg-accent px-3 py-1.5 text-sm font-semibold text-accent-ink"
            onClick={() => freezable.forEach((b) => moveToFreezer(b.batchId))}
          >
            Freeze it
          </button>
        </div>
      )}

      {d.expired.length > 0 && (
        <div className="mt-2 flex items-center justify-between gap-2 rounded-2xl bg-red-soft px-3 py-2 text-[15px]">
          <span>{formatVolume(expiredMl, units)} expired</span>
          <button
            type="button"
            className="pressable shrink-0 rounded-xl bg-red px-3 py-1.5 text-sm font-semibold text-white"
            onClick={() => d.expired.forEach((b) => discardBatch(b.id))}
          >
            Discard
          </button>
        </div>
      )}

    </section>
  );
}

const DISMISS_KEY = "cora.dismissedSuggestion";

/** Dismissing hides the same kind of nudge until 4 more feeding sessions have been logged. */
export function SuggestionBanner({ d, units, className }: { d: Dashboard; units: Units; className?: string }) {
  const { updateSettings } = useCora();
  const [dismissed, setDismissed] = useState<{ kind: string; count: number; target: number } | null>(null);
  useEffect(() => {
    try {
      setDismissed(JSON.parse(localStorage.getItem(DISMISS_KEY) ?? "null"));
    } catch {
      setDismissed(null);
    }
  }, []);
  const s = d.suggestion;
  if (!s) return null;
  const hidden =
    dismissed &&
    dismissed.kind === s.kind &&
    Math.abs(dismissed.target - s.fromMl) < 0.5 &&
    d.sessions.length - dismissed.count < 4;
  if (hidden) return null;
  return (
    <div className={cx("fade-in flex items-center gap-3 rounded-3xl bg-accent-soft px-5 py-3", className)}>
      <div className="flex-1 text-[15px]">
        <span className="font-semibold">Try {formatVolume(s.toMl, units)}?</span> <span className="text-muted">{s.reason}</span>
      </div>
      <button
        type="button"
        className="pressable rounded-xl bg-accent px-3 py-2 text-sm font-semibold text-accent-ink"
        onClick={() => updateSettings({ target_amount_ml: Math.round(s.toMl * 100) / 100 })}
      >
        Use
      </button>
      <button
        type="button"
        aria-label="Dismiss"
        className="pressable h-9 w-9 rounded-full text-xl text-muted"
        onClick={() => {
          const v = { kind: s.kind, count: d.sessions.length, target: s.fromMl };
          localStorage.setItem(DISMISS_KEY, JSON.stringify(v));
          setDismissed(v);
        }}
      >
        ×
      </button>
    </div>
  );
}
