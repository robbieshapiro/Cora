"use client";
import { useMemo, useState } from "react";
import { Gate } from "@/components/Gate";
import { BottleIcon, Drop, PencilIcon } from "@/components/LogButtons";
import { Group, Page } from "@/components/Page";
import { SheetsProvider, useSheets } from "@/components/Sheets";
import { cx } from "@/components/ui";
import { useCora } from "@/lib/store";
import { formatTime } from "@/lib/time";
import type { CoraEvent } from "@/lib/types";
import { formatVolume, type Units } from "@/lib/units";

export default function HistoryPage() {
  return (
    <Gate>
      <SheetsProvider>
        <HistoryScreen />
      </SheetsProvider>
    </Gate>
  );
}

type Filter = "all" | "feed" | "diaper" | "pump";
const FILTERS: { value: Filter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "feed", label: "Feeds" },
  { value: "diaper", label: "Diapers" },
  { value: "pump", label: "Pumps" },
];

function HistoryScreen() {
  const { events, settings } = useCora();
  const { open } = useSheets();
  const [filter, setFilter] = useState<Filter>("all");
  const units = settings?.units ?? "oz";

  const days = useMemo(() => {
    const list = events
      .filter((e) => e.type !== "sleep" && (filter === "all" || e.type === filter))
      .sort((a, b) => Date.parse(b.start_at) - Date.parse(a.start_at));
    const groups: { key: string; label: string; items: CoraEvent[] }[] = [];
    for (const e of list) {
      const d = new Date(e.start_at);
      const key = d.toDateString();
      let g = groups[groups.length - 1];
      if (!g || g.key !== key) {
        g = { key, label: dayLabel(d), items: [] };
        groups.push(g);
      }
      g.items.push(e);
    }
    return groups;
  }, [events, filter]);

  return (
    <Page title="History">
      <div className="flex gap-2 overflow-x-auto">
        {FILTERS.map((f) => (
          <button
            key={f.value}
            type="button"
            onClick={() => setFilter(f.value)}
            className={cx(
              "pressable h-10 shrink-0 rounded-full px-4 text-[15px] font-semibold",
              filter === f.value ? "bg-ink text-bg" : "bg-card text-ink shadow-card",
            )}
          >
            {f.label}
          </button>
        ))}
      </div>
      <p className="-mt-3 px-1 text-[13px] text-muted">Tap any entry to change the amount or time, or to delete it.</p>
      {days.map((g) => (
        <Group key={g.key} title={`${g.label} · ${summary(g.items, units)}`}>
          {g.items.map((e) => (
            <button
              key={e.id}
              type="button"
              onClick={() => open(e.type === "feed" ? "fed" : e.type === "pump" ? "pump" : "diaper", e)}
              className="flex min-h-14 w-full items-center gap-3 px-4 py-2.5 text-left active:bg-card-2"
            >
              <span className="tabular w-[72px] shrink-0 text-[15px] text-muted">{formatTime(e.start_at)}</span>
              <Icon e={e} />
              <span className="min-w-0 flex-1">
                <span className="block text-[17px] font-semibold">{title(e, units)}</span>
                {sub(e, units) && <span className="block truncate text-[13px] text-muted">{sub(e, units)}</span>}
              </span>
              <span className="flex shrink-0 items-center gap-1 rounded-full bg-card-2 px-3 py-1.5 text-[13px] font-semibold text-accent-strong">
                <PencilIcon className="h-3.5 w-3.5" /> Edit
              </span>
            </button>
          ))}
        </Group>
      ))}
      {!days.length && <p className="py-16 text-center text-muted">Nothing logged yet.</p>}
      <p className="text-center text-[13px] text-muted">Showing the last 3 weeks.</p>
    </Page>
  );
}

function dayLabel(d: Date) {
  const today = new Date();
  const y = new Date(today);
  y.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return "Today";
  if (d.toDateString() === y.toDateString()) return "Yesterday";
  return d.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" });
}

function summary(items: CoraEvent[], u: Units) {
  const feeds = items.filter((e) => e.type === "feed");
  const ml = feeds.reduce((a, e) => a + (e.amount_ml ?? 0), 0);
  const diapers = items.filter((e) => e.type === "diaper").length;
  const parts = [];
  if (feeds.length) parts.push(`${feeds.length} feeds, ${formatVolume(ml, u)}`);
  if (diapers) parts.push(`${diapers} diapers`);
  return parts.join(" · ") || "pumps";
}

const SOURCE: Record<string, string> = { breast_milk: "Breast milk", formula: "Formula", mixed: "Breast milk + formula", breast: "Nursed" };

function title(e: CoraEvent, u: Units) {
  if (e.type === "feed") return e.amount_ml ? `Feed · ${formatVolume(e.amount_ml, u)}` : "Feed · nursed";
  if (e.type === "pump") return `Pump · ${formatVolume(e.amount_ml ?? 0, u)}`;
  const wet = !!e.details?.wet;
  const dirty = !!e.details?.dirty;
  return `Diaper · ${wet && dirty ? "Wet + dirty" : dirty ? "Dirty" : "Wet"}`;
}

function sub(e: CoraEvent, u: Units) {
  if (e.type === "feed") {
    const s = SOURCE[e.feed_source ?? ""] ?? "";
    const bm = Number(e.details?.breast_milk_ml ?? 0);
    return e.feed_source === "mixed" && bm ? `${s} (${formatVolume(bm, u)} breast milk)` : s;
  }
  if (e.type === "diaper") return [e.details?.color, e.details?.consistency].filter(Boolean).join(" · ");
  return "";
}

function Icon({ e }: { e: CoraEvent }) {
  const box = "flex h-9 w-9 shrink-0 items-center justify-center rounded-full";
  if (e.type === "feed")
    return (
      <span className={cx(box, "bg-accent-soft text-accent-strong")}>
        <BottleIcon className="h-5 w-5" />
      </span>
    );
  if (e.type === "pump") return <span className={cx(box, "bg-card-2 text-lg font-bold text-accent-strong")}>+</span>;
  return (
    <span className={cx(box, "bg-card-2")}>
      <Drop color={e.details?.dirty ? "#a57c52" : "#7fa7c9"} />
    </span>
  );
}
