"use client";
import { useRef } from "react";
import { formatTime } from "@/lib/time";
import { cx } from "./ui";

const OFFSETS = [0, 10, 20, 30, 45];

/**
 * When something started: big chips for common offsets plus the native iOS time wheel.
 * `value` is an absolute Date; times picked in the future roll back to yesterday.
 */
export function TimePicker({ value, onChange, label = "Started" }: { value: Date; onChange: (d: Date) => void; label?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const now = Date.now();
  const offset = Math.round((now - value.getTime()) / 60_000);
  const chip = OFFSETS.find((m) => Math.abs(offset - m) <= 1);
  const custom = chip === undefined;
  const hhmm = `${String(value.getHours()).padStart(2, "0")}:${String(value.getMinutes()).padStart(2, "0")}`;

  return (
    <div>
      <div className="mb-2 flex items-baseline justify-between">
        <span className="text-[13px] font-semibold uppercase tracking-wider text-muted">{label}</span>
        <span className="tabular text-xl font-semibold">{formatTime(value)}</span>
      </div>
      <div className="grid grid-cols-3 gap-2">
        {OFFSETS.map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => onChange(new Date(Date.now() - m * 60_000))}
            className={cx(
              "pressable h-12 rounded-2xl text-[15px] font-semibold",
              chip === m ? "bg-accent text-accent-ink" : "bg-card-2 text-ink",
            )}
          >
            {m === 0 ? "Now" : `${m} min ago`}
          </button>
        ))}
        <label
          className={cx(
            "pressable relative flex h-12 items-center justify-center rounded-2xl text-[15px] font-semibold",
            custom ? "bg-accent text-accent-ink" : "bg-card-2 text-ink",
          )}
        >
          {custom ? formatTime(value) : "Pick time"}
          <input
            ref={input}
            type="time"
            aria-label="Pick a time"
            value={hhmm}
            onChange={(e) => {
              const [h, m] = e.target.value.split(":").map(Number);
              if (Number.isNaN(h)) return;
              const d = new Date();
              d.setHours(h, m, 0, 0);
              if (d.getTime() > Date.now() + 60_000) d.setDate(d.getDate() - 1);
              onChange(d);
            }}
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          />
        </label>
      </div>
    </div>
  );
}

/** Date + time for editing older entries in History. */
export function DateTimeField({ value, onChange, label = "Time" }: { value: Date; onChange: (d: Date) => void; label?: string }) {
  const p = (n: number) => String(n).padStart(2, "0");
  const v = `${value.getFullYear()}-${p(value.getMonth() + 1)}-${p(value.getDate())}T${p(value.getHours())}:${p(value.getMinutes())}`;
  return (
    <label className="block">
      <span className="mb-2 block text-[13px] font-semibold uppercase tracking-wider text-muted">{label}</span>
      <input
        type="datetime-local"
        value={v}
        onChange={(e) => e.target.value && onChange(new Date(e.target.value))}
        className="h-12 w-full rounded-2xl bg-card-2 px-4 text-[17px] font-semibold outline-none focus:ring-2 focus:ring-accent"
      />
    </label>
  );
}
