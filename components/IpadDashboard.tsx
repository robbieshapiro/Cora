"use client";
import type { Dashboard } from "@/lib/derive";
import type { Units } from "@/lib/units";
import { NextFeedCard } from "./NextFeedCard";
import { DiaperTile, FeedsTile, StashTile, SuggestionBanner } from "./Tiles";
import { TopBar } from "./TopBar";
import { UndoToast } from "./UndoToast";

export function IpadDashboard({ d, units, now, shift, onClock }: { d: Dashboard; units: Units; now: Date; shift: { x: number; y: number }; onClock: () => void }) {
  return (
    <main
      className="flex h-dvh flex-col gap-4 overflow-hidden pb-6 pt-safe pl-[max(2rem,env(safe-area-inset-left))] pr-[max(2rem,env(safe-area-inset-right))] transition-transform duration-[2000ms]"
      style={{ transform: `translate(${shift.x}px, ${shift.y}px)` }}
    >
      <TopBar now={now} variant="ipad" onClock={onClock} />
      <div className="grid min-h-0 flex-1 grid-cols-[3fr_2fr] gap-5">
        <div className="flex min-h-0 flex-col gap-4">
          <div className="min-h-0 flex-1">
            <NextFeedCard d={d} units={units} variant="ipad" />
          </div>
          <SuggestionBanner d={d} units={units} />
        </div>
        <div className="-mr-2 flex min-h-0 flex-col gap-2.5 overflow-y-auto pb-1 pr-2">
          <FeedsTile d={d} units={units} size="ipad" />
          <DiaperTile d={d} size="ipad" now={now} />
          <StashTile d={d} units={units} size="ipad" now={now} />
        </div>
      </div>
      <UndoToast className="bottom-8" />
    </main>
  );
}
