"use client";
import { useRef, useState } from "react";
import type { Dashboard } from "@/lib/derive";
import { useCora } from "@/lib/store";
import type { Units } from "@/lib/units";
import { NextFeedCard } from "./NextFeedCard";
import { useSheets } from "./Sheets";
import { AdjustFeedButton, DiaperButtons, FeedNowButton } from "./LogButtons";
import { TabBar } from "./TabBar";
import { DiaperTile, FeedsTile, StashTile, SuggestionBanner } from "./Tiles";
import { TopBar } from "./TopBar";
import { UndoToast } from "./UndoToast";
import { cx } from "./ui";

const PULL_TRIGGER = 70;

export function PhoneDashboard({ d, units, now }: { d: Dashboard; units: Units; now: Date }) {
  const { refresh } = useCora();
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
        </div>
      </div>
      <QuickBar onPump={() => open("pump")} />
      <TabBar />
      <UndoToast className="bottom-[calc(env(safe-area-inset-bottom)+196px)]" />
    </div>
  );
}


/** Always-visible log buttons above the tab bar. */
function QuickBar({ onPump }: { onPump: () => void }) {
  return (
    <div className="space-y-2 border-t border-line bg-card/90 px-3 pb-2 pt-3 backdrop-blur-xl pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))]">
      <div className="mx-auto flex max-w-xl gap-2">
        <FeedNowButton size="md" className="flex-[2.2]" />
        <AdjustFeedButton label="Adjust" className="h-[68px] flex-1 flex-col !gap-0.5 text-[14px]" />
      </div>
      <div className="mx-auto flex max-w-xl gap-2">
        <DiaperButtons className="flex-[3]" btn="h-11 text-[15px]" />
        <button
          type="button"
          onClick={onPump}
          className="pressable flex h-11 flex-1 items-center justify-center gap-1 rounded-2xl bg-accent-soft text-[15px] font-semibold text-accent-strong"
        >
          + Pump
        </button>
      </div>
    </div>
  );
}
