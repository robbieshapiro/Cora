import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { parse } from "csv-parse/sync";
import {
  parseDiaperContents,
  parseLocalTime,
  parseRows,
  parseSideTime,
  parseVolumeMl,
  type HuckleberryRow,
} from "@/lib/huckleberry";
import { groupSessions, nextFeedAt } from "@/lib/schedule";
import { ozToMl } from "@/lib/units";

const rows: HuckleberryRow[] = parse(readFileSync(path.join(__dirname, "fixtures/huckleberry.csv")), {
  columns: true,
  skip_empty_lines: true,
});

describe("field parsers", () => {
  it("parses mixed units to ml", () => {
    expect(parseVolumeMl("2oz")).toBeCloseTo(59.15, 1);
    expect(parseVolumeMl("0.5oz")).toBeCloseTo(14.79, 1);
    expect(parseVolumeMl("40ml")).toBe(40);
    expect(parseVolumeMl("40 mL")).toBe(40);
    expect(parseVolumeMl("")).toBeNull();
    expect(parseVolumeMl("Poo:medium")).toBeNull();
  });

  it("parses side times as HH:MM minutes", () => {
    expect(parseSideTime("00:04R")).toEqual({ side: "right", minutes: 4 });
    expect(parseSideTime("00:02L")).toEqual({ side: "left", minutes: 2 });
    expect(parseSideTime("01:05L")).toEqual({ side: "left", minutes: 65 });
    expect(parseSideTime("")).toBeNull();
  });

  it("converts New York local time to UTC across DST", () => {
    expect(parseLocalTime("2026-12-10 18:45")).toBe("2026-12-10T23:45:00.000Z"); // EST
    expect(parseLocalTime("2026-07-01 08:00")).toBe("2026-07-01T12:00:00.000Z"); // EDT
  });

  it("parses diaper contents", () => {
    expect(parseDiaperContents("Poo:medium")).toEqual({ wet: false, dirty: true, poo_size: "medium" });
    expect(parseDiaperContents("Pee:medium")).toEqual({ wet: true, dirty: false, pee_size: "medium" });
    expect(parseDiaperContents("Pee:small, Poo:large")).toMatchObject({ wet: true, dirty: true });
  });
});

describe("real export fixture", () => {
  const { events, skipped } = parseRows(rows);
  const byType = (t: string) => events.filter((e) => e.type === t);

  it("imports every row", () => {
    expect(rows).toHaveLength(40);
    expect(skipped).toEqual([]);
    expect(byType("feed")).toHaveLength(29);
    expect(byType("pump")).toHaveLength(5);
    expect(byType("diaper")).toHaveLength(6);
  });

  it("sorts oldest first and stores UTC", () => {
    expect(events[0].start_at).toBe("2026-12-07T23:30:00.000Z"); // 2026-12-07 18:30 EST diaper
    expect(events.at(-1)?.start_at).toBe("2026-12-10T23:45:00.000Z");
  });

  it("parses bottle feeds with source and volume", () => {
    const f = events.find((e) => e.start_at === parseLocalTime("2026-12-08 23:43"))!;
    expect(f).toMatchObject({ type: "feed", feed_source: "formula", amount_ml: 30 });
    const g = events.find((e) => e.start_at === parseLocalTime("2026-12-10 18:45"))!;
    expect(g.amount_ml).toBeCloseTo(ozToMl(2), 1);
    expect(g.feed_source).toBe("breast_milk");
  });

  it("parses direct breastfeeding into side minutes with no volume", () => {
    const n = events.find((e) => e.start_at === parseLocalTime("2026-12-08 00:25"))!;
    expect(n).toMatchObject({ feed_source: "breast", amount_ml: null, breast_side_minutes: { right: 4, left: 2 } });
    expect(n.end_at).toBe(parseLocalTime("2026-12-08 00:32"));
    const only = events.find((e) => e.start_at === parseLocalTime("2026-12-08 06:22"))!;
    expect(only.breast_side_minutes).toEqual({ left: 1 });
  });

  it("parses pumps from Start Condition", () => {
    const p = events.find((e) => e.start_at === parseLocalTime("2026-12-08 11:15"))!;
    expect(p).toMatchObject({ type: "pump" });
    expect(p.amount_ml).toBeCloseTo(14.79, 1);
    expect(p.end_at).toBe(parseLocalTime("2026-12-08 11:30"));
  });

  it("stores diaper color, consistency and contents in details", () => {
    const d = events.find((e) => e.start_at === parseLocalTime("2026-12-09 00:15"))!;
    expect(d.details).toMatchObject({ color: "brown", consistency: "runny", dirty: true, wet: false, poo_size: "medium" });
    const pee = events.find((e) => e.start_at === parseLocalTime("2026-12-08 00:17"))!;
    expect(pee.details).toMatchObject({ wet: true, dirty: false });
    expect(pee.details).not.toHaveProperty("color");
  });

  it("gives every row a stable, unique import key", () => {
    const keys = new Set(events.map((e) => e.import_key));
    expect(keys.size).toBe(events.length);
    expect(parseRows(rows).events.map((e) => e.import_key)).toEqual(events.map((e) => e.import_key));
  });

  it("merges top-ups into sessions for interval math", () => {
    const feeds = byType("feed").map((e, i) => ({ ...e, id: String(i) }));
    const sessions = groupSessions(feeds);
    // 29 feed rows, 4 BM+formula top-up pairs → 25 sessions
    expect(sessions).toHaveLength(25);
    const topUp = sessions.find((s) => s.start.toISOString() === parseLocalTime("2026-12-08 23:30"))!;
    expect(topUp.feeds).toHaveLength(2);
    expect(topUp.volumeMl).toBe(50);
    expect(topUp.breastMilkMl).toBe(20);
    expect(nextFeedAt(sessions, { interval_min: 180, max_interval_min: 240, target_amount_ml: 66 })?.toISOString()).toBe(
      "2026-12-11T02:45:00.000Z",
    );
  });
});
