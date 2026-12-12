/**
 * Demo data for previewing the UI without a Supabase project (open /?demo).
 * Writes stay local to the browser. Exit with /?demo=off.
 */
import type { Baby, CoraEvent, MilkBatch, Settings, Weight } from "./types";
import { computeExpiresAt, DEFAULT_RULES } from "./stash";
import { ozToMl } from "./units";

export const DEMO_KEY = "cora.demo";

export function demoEnabled(): boolean {
  if (typeof window === "undefined") return false;
  const q = new URLSearchParams(window.location.search).get("demo");
  if (q === "off") localStorage.removeItem(DEMO_KEY);
  else if (q !== null) localStorage.setItem(DEMO_KEY, "1");
  return localStorage.getItem(DEMO_KEY) === "1";
}

export function demoData(now = new Date()) {
  const baby: Baby = { id: "demo-baby", household_id: "demo-home", name: "Cora", birth_date: "2026-12-06" };
  const settings: Settings = {
    baby_id: baby.id,
    interval_min: 180,
    max_interval_min: 240,
    target_amount_ml: ozToMl(2.25),
    daily_target_ml: ozToMl(18),
    night_start: "21:00:00",
    night_end: "07:00:00",
    units: "oz",
    topup_window_min: 20,
    ...DEFAULT_RULES,
  };
  const H = 3_600_000;
  const at = (hoursAgo: number) => new Date(now.getTime() - hoursAgo * H).toISOString();
  let i = 0;
  const ev = (p: Partial<CoraEvent> & Pick<CoraEvent, "type" | "start_at">): CoraEvent => ({
    id: `demo-ev-${i++}`,
    baby_id: baby.id,
    end_at: null,
    amount_ml: null,
    feed_source: null,
    breast_side_minutes: null,
    details: {},
    logged_by: null,
    device: "demo",
    ...p,
  });

  const events: CoraEvent[] = [];
  // Four days of feeds every ~3h, mostly 2-2.25 oz, last one 1h48m ago.
  for (let h = 1.8, n = 0; h < 96; h += 3 + ((n * 7) % 5) / 10, n++) {
    const oz = n % 4 === 0 ? 2 : 2.25;
    if (n % 6 === 3) {
      events.push(ev({ type: "feed", start_at: at(h), amount_ml: ozToMl(1.5), feed_source: "breast_milk" }));
      events.push(ev({ type: "feed", start_at: at(h - 0.25), amount_ml: ozToMl(0.75), feed_source: "formula" }));
    } else {
      events.push(ev({ type: "feed", start_at: at(h), amount_ml: ozToMl(oz), feed_source: "breast_milk" }));
    }
  }
  for (const [h, wet, dirty] of [
    [0.9, true, false],
    [2.4, true, true],
    [5.2, true, false],
    [8.1, false, true],
    [11.5, true, false],
    [14.0, true, false],
  ] as const) {
    events.push(ev({ type: "diaper", start_at: at(h), details: { wet, dirty, ...(dirty ? { color: "yellow", consistency: "seedy" } : {}) } }));
  }
  events.push(ev({ type: "pump", start_at: at(3), amount_ml: ozToMl(4), details: { location: "fridge" } }));
  events.sort((a, b) => a.start_at.localeCompare(b.start_at));

  let j = 0;
  const batch = (oz: number, location: MilkBatch["location"], pumpedHoursAgo: number, extra: Partial<MilkBatch> = {}): MilkBatch => {
    const b: MilkBatch = {
      id: `demo-b-${j++}`,
      baby_id: baby.id,
      pump_event_id: null,
      volume_ml: ozToMl(oz),
      remaining_ml: ozToMl(oz),
      pumped_at: at(pumpedHoursAgo),
      location,
      frozen_at: location === "freezer" ? at(pumpedHoursAgo) : null,
      thawed_at: null,
      expires_at: "",
      status: "available",
      ...extra,
    };
    return { ...b, expires_at: computeExpiresAt(b, settings) };
  };
  const batches: MilkBatch[] = [
    batch(6, "fridge", 76), // expires tomorrow-ish → "Use first"
    batch(4, "fridge", 3),
    batch(5, "fridge", 30),
    batch(3, "thawed", 24 * 20, { thawed_at: at(4), remaining_ml: ozToMl(1.5) }),
    batch(5, "freezer", 24 * 40),
    batch(5, "freezer", 24 * 25),
    batch(4, "freezer", 24 * 12),
    batch(2, "fridge", 24 * 5, { status: "expired" }),
  ];
  const weights: Weight[] = [{ id: "demo-w", baby_id: baby.id, date: "2026-12-10", weight_oz: 7 * 16 + 4 }];
  return { baby, settings, events, batches, weights };
}
