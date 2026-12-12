"use client";
import type { Dashboard } from "@/lib/derive";
import { useCora } from "@/lib/store";
import { formatClock } from "@/lib/time";
import { formatVolume, type Units } from "@/lib/units";
import { useSheets } from "./Sheets";
import { UndoToast } from "./UndoToast";
import { cx } from "./ui";

const NIGHT_STATE = {
  none: "text-ember-dim",
  upcoming: "text-ember",
  due: "text-[#d08a2c]",
  overdue: "text-[#b9503c]",
} as const;

/** Near-black, dim warm amber. Only the next feed and FED at full size. */
export function NightDashboard({ d, units, shift }: { d: Dashboard; units: Units; shift: { x: number; y: number } }) {
  const { open } = useSheets();
  const { sync } = useCora();
  const clock = d.dueAt ? formatClock(d.dueAt) : null;
  const days = d.supply.totalDays;
  return (
    <main
      className="flex h-dvh flex-col items-center justify-center bg-night px-10 text-ember transition-transform duration-[2000ms]"
      style={{ transform: `translate(${shift.x}px, ${shift.y}px)` }}
    >
      <span
        className={cx("absolute right-8 top-8 h-2 w-2 rounded-full", sync === "synced" ? "bg-ember-dim" : sync === "error" ? "bg-[#b9503c]" : "bg-ember")}
        style={{ opacity: 0.6 }}
      />
      <div className="flex items-baseline gap-4">
        <span className="tabular font-semibold leading-none tracking-[-0.04em]" style={{ fontSize: "clamp(140px, 17vw, 220px)" }}>
          {clock ? clock.time : "--:--"}
        </span>
        {clock && <span className="text-5xl font-semibold text-ember-dim">{clock.ampm}</span>}
      </div>
      <div className={cx("mt-4 text-5xl font-semibold", NIGHT_STATE[d.status.state])}>{d.status.label}</div>
      <div className="mt-2 text-3xl text-ember-dim">{formatVolume(d.targetMl, units)}</div>
      <button
        type="button"
        onClick={() => open("fed")}
        className="pressable mt-10 h-32 w-full max-w-2xl rounded-[32px] bg-[#2a1a0c] text-6xl font-bold text-ember"
      >
        FED
      </button>
      <div className="absolute inset-x-12 bottom-8 flex justify-between text-xl text-ember-dim">
        <span>
          {d.wet} wet · {d.dirty} dirty
        </span>
        <span>{days == null ? "" : `${days.toFixed(1)}d supply`}</span>
      </div>
      <UndoToast className="bottom-24" />
    </main>
  );
}
