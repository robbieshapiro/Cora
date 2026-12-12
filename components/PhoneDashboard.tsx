"use client";
import { useRef, useState } from "react";
import type { Dashboard } from "@/lib/derive";
import { useCora } from "@/lib/store";
import { useLongPress } from "@/lib/hooks";
import type { Units } from "@/lib/units";
import { NextFeedCard } from "./NextFeedCard";
import { useSheets } from "./Sheets";
import { DiaperTile, FeedsTile, StashTile, SuggestionBanner } from "./Tiles";
import { TopBar } from "./TopBar";
import { UndoToast } from "./UndoToast";
import { cx } from "./ui";

const PULL_TRIGGER = 70;

export function PhoneDashboard({ d, units, now }: { d: Dashboard; units: Units; now: Date }) {
  const { refresh, logDiaper } = useCora();
  const { open } = useSheets();
  const scroller = useRef<HTMLDivElement>(null);
  const startY = useRef<number | null>(null);
  const [pull, setPull] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  const onTouchStart = (e: React.TouchEvent) => {
    startY.current = scroller.current && scroller.current.scrollTop <= 0 ? e.touches[0].clientY : null;
  };
  const onTouchMove = (e: React.TouchEvent) => {
    if (startY.current == null) return;
    const dy = e.touches[0].clientY - startY.current;
    setPull(dy > 0 ? Math.min(110, dy * 0.5) : 0);
  };
  const onTouchEnd = async () => {
    if (startY.current == null) return;
    startY.current = null;
    if (pull >= PULL_TRIGGER) {
      setRefreshing(true);
      setPull(50);
      await refresh().catch(() => {});
      setRefreshing(false);
    }
    setPull(0);
  };

  return (
    <div className="flex h-dvh flex-col">
      <div
        ref={scroller}
        className="flex-1 overflow-y-auto overscroll-contain pt-safe pl-safe pr-safe"
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
      >
        <div className="flex h-0 items-end justify-center overflow-visible text-sm text-muted" style={{ transform: `translateY(${pull}px)` }}>
          {(pull > 10 || refreshing) && (
            <span className={cx("-translate-y-6", refreshing && "animate-pulse")}>
              {refreshing ? "Refreshing…" : pull >= PULL_TRIGGER ? "Release to refresh" : "Pull to refresh"}
            </span>
          )}
        </div>
        <div
          className={cx("mx-auto max-w-xl space-y-4 px-4 pb-6 pt-2", startY.current == null && "transition-transform duration-300")}
          style={{ transform: `translateY(${pull}px)` }}
        >
          <TopBar now={now} variant="phone" />
          <NextFeedCard d={d} units={units} variant="phone" />
          <SuggestionBanner d={d} units={units} />
          <FeedsTile d={d} units={units} size="phone" />
          <DiaperTile d={d} size="phone" now={now} />
          <StashTile d={d} units={units} size="phone" now={now} />
          <p className="pt-2 text-center text-xs text-muted">Hold Wet or Dirty below for color and consistency.</p>
        </div>
      </div>
      <ActionBar
        onFed={() => open("fed")}
        onWet={() => logDiaper({ wet: true, dirty: false })}
        onDirty={() => logDiaper({ wet: false, dirty: true })}
        onDetails={() => open("diaper")}
        onPump={() => open("pump")}
      />
      <UndoToast className="bottom-[calc(env(safe-area-inset-bottom)+104px)]" />
    </div>
  );
}


function ActionBar({
  onFed,
  onWet,
  onDirty,
  onDetails,
  onPump,
}: {
  onFed: () => void;
  onWet: () => void;
  onDirty: () => void;
  onDetails: () => void;
  onPump: () => void;
}) {
  const wet = useLongPress(onDetails, onWet);
  const dirty = useLongPress(onDetails, onDirty);
  const small = "pressable flex h-14 flex-1 flex-col items-center justify-center rounded-2xl bg-card-2 text-[13px] font-semibold";
  return (
    <nav className="border-t border-line bg-card/90 pb-safe pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] pt-3 backdrop-blur-xl">
      <div className="mx-auto flex max-w-xl items-stretch gap-2">
        <button type="button" onClick={onFed} className="pressable h-14 flex-[1.6] rounded-2xl bg-accent text-xl font-bold text-accent-ink">
          FED
        </button>
        <button type="button" {...wet} className={small}>
          <Drop color="#7fa7c9" />Wet
        </button>
        <button type="button" {...dirty} className={small}>
          <Drop color="#a57c52" />Dirty
        </button>
        <button type="button" onClick={onPump} className={small}>
          <span className="text-xl leading-none font-medium text-accent-strong">+</span>Pump
        </button>
      </div>
    </nav>
  );
}

function Drop({ color }: { color: string }) {
  return (
    <svg viewBox="0 0 24 24" className="mb-0.5 h-5 w-5" aria-hidden>
      <path d="M12 3.5c-3.2 4-6 7.4-6 10.6a6 6 0 0 0 12 0c0-3.2-2.8-6.6-6-10.6Z" fill={color} />
    </svg>
  );
}
