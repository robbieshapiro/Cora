import { describe, expect, it } from "vitest";
import {
  effectiveDailyTargetMl,
  feedStatus,
  formatDuration,
  groupSessions,
  nextFeedAt,
  perFeedCeilingMl,
  suggestAmount,
  type FeedLike,
  type ScheduleSettings,
} from "@/lib/schedule";
import { ozToMl, OZ_STEP_ML } from "@/lib/units";

const S: ScheduleSettings = { interval_min: 180, max_interval_min: 240, target_amount_ml: ozToMl(2.25) };

let n = 0;
const feed = (start: string, oz: number | null, source: FeedLike["feed_source"] = "breast_milk", bm?: number): FeedLike => ({
  id: `f${n++}`,
  start_at: start,
  amount_ml: oz == null ? null : ozToMl(oz),
  feed_source: source,
  breast_milk_ml: bm == null ? null : ozToMl(bm),
});

describe("groupSessions", () => {
  it("merges a formula top-up within 20 minutes into one session", () => {
    const s = groupSessions([
      feed("2026-12-08T20:25:00Z", 0.68),
      feed("2026-12-08T20:39:00Z", 0.17, "formula"),
      feed("2026-12-08T23:30:00Z", 0.68),
    ]);
    expect(s).toHaveLength(2);
    expect(s[0].start.toISOString()).toBe("2026-12-08T20:25:00.000Z");
    expect(s[0].feeds).toHaveLength(2);
    expect(s[0].volumeMl).toBeCloseTo(ozToMl(0.85));
    expect(s[0].breastMilkMl).toBeCloseTo(ozToMl(0.68));
  });

  it("keeps feeds more than 20 minutes apart separate", () => {
    const s = groupSessions([feed("2026-12-08T00:25:00Z", null, "breast"), feed("2026-12-08T01:27:00Z", 0.5, "formula")]);
    expect(s).toHaveLength(2);
    expect(s[0].hasVolume).toBe(false);
  });

  it("sorts unsorted input", () => {
    const s = groupSessions([feed("2026-12-10T12:00:00Z", 2), feed("2026-12-10T09:00:00Z", 2)]);
    expect(s[0].start.toISOString()).toBe("2026-12-10T09:00:00.000Z");
  });

  it("counts only the breast milk part of a mixed bottle", () => {
    const s = groupSessions([feed("2026-12-10T09:00:00Z", 2, "mixed", 1.5)]);
    expect(s[0].breastMilkMl).toBeCloseTo(ozToMl(1.5));
    expect(s[0].volumeMl).toBeCloseTo(ozToMl(2));
  });
});

describe("nextFeedAt", () => {
  it("is last session start + target interval", () => {
    const s = groupSessions([feed("2026-12-10T18:45:00Z", 2)]);
    expect(nextFeedAt(s, S)?.toISOString()).toBe("2026-12-10T21:45:00.000Z");
  });

  it("anchors on the first row of a top-up session", () => {
    const s = groupSessions([feed("2026-12-10T18:45:00Z", 1.5), feed("2026-12-10T19:00:00Z", 0.5, "formula")]);
    expect(nextFeedAt(s, S)?.toISOString()).toBe("2026-12-10T21:45:00.000Z");
  });

  it("never schedules past the max interval", () => {
    const s = groupSessions([feed("2026-12-10T18:00:00Z", 2)]);
    expect(nextFeedAt(s, { ...S, interval_min: 300, max_interval_min: 240 })?.toISOString()).toBe(
      "2026-12-10T22:00:00.000Z",
    );
  });

  it("returns null with no history", () => {
    expect(nextFeedAt([], S)).toBeNull();
  });
});

describe("feedStatus", () => {
  const due = new Date("2026-12-10T21:45:00Z");
  it("upcoming with countdown", () => {
    const st = feedStatus(due, new Date("2026-12-10T20:33:00Z"));
    expect(st.state).toBe("upcoming");
    expect(st.label).toBe("in 1h 12m");
  });
  it("due within 15 minutes after", () => {
    expect(feedStatus(due, new Date("2026-12-10T21:45:00Z")).label).toBe("Due now");
    expect(feedStatus(due, new Date("2026-12-10T21:58:00Z")).state).toBe("due");
  });
  it("overdue after the grace window", () => {
    const st = feedStatus(due, new Date("2026-12-10T22:07:00Z"));
    expect(st.state).toBe("overdue");
    expect(st.label).toBe("Overdue 22m");
  });
  it("handles no feeds", () => {
    expect(feedStatus(null, new Date()).state).toBe("none");
  });
});

describe("formatDuration", () => {
  it("formats", () => {
    expect(formatDuration(45)).toBe("45m");
    expect(formatDuration(60)).toBe("1h");
    expect(formatDuration(72)).toBe("1h 12m");
  });
});

describe("perFeedCeilingMl", () => {
  it("is 2.5 oz/lb/day spread over feeds per day", () => {
    // 7 lb, 3h → 8 feeds, 17.5 oz/day, 2.1875 oz per feed
    expect(perFeedCeilingMl(112, S)).toBeCloseTo(ozToMl(2.1875));
  });
  it("caps the day at 32 oz", () => {
    // 16 lb would be 40 oz/day; capped to 32 → 4 oz/feed on 3h
    expect(perFeedCeilingMl(256, S)).toBeCloseTo(ozToMl(4));
  });
  it("needs a weight", () => {
    expect(perFeedCeilingMl(null, S)).toBeNull();
  });
});

describe("effectiveDailyTargetMl", () => {
  it("uses the explicit daily target when set", () => {
    expect(effectiveDailyTargetMl({ ...S, daily_target_ml: 500 })).toBe(500);
  });
  it("falls back to per-feed target × feeds per day", () => {
    expect(effectiveDailyTargetMl(S)).toBeCloseTo(ozToMl(18));
  });
});

describe("suggestAmount", () => {
  const series = (ozs: number[]) =>
    groupSessions(ozs.map((oz, i) => feed(new Date(Date.UTC(2026, 11, 10, i * 3)).toISOString(), oz)));
  const heavy = 9 * 16; // 9 lb → ceiling 2.81 oz/feed on 3h

  it("suggests +0.25 oz when she finished 3 of the last 4", () => {
    const s = suggestAmount(series([2.25, 2.25, 2.0, 2.25]), S, heavy);
    expect(s?.kind).toBe("increase");
    expect(s?.toMl).toBeCloseTo(S.target_amount_ml + OZ_STEP_ML);
  });

  it("suggests -0.25 oz when she left more than 0.5 oz on 3 of 4", () => {
    const s = suggestAmount(series([1.5, 1.5, 2.25, 1.6]), S, heavy);
    expect(s?.kind).toBe("decrease");
    expect(s?.toMl).toBeCloseTo(S.target_amount_ml - OZ_STEP_ML);
  });

  it("does nothing when she's slightly under (the imported 2 oz history vs a 2.25 target)", () => {
    expect(suggestAmount(series([2, 2, 2, 2]), S, heavy)).toBeNull();
  });

  it("won't suggest an increase past the weight ceiling", () => {
    // 7 lb → ceiling 2.19 oz; 2.25 + 0.25 is over
    expect(suggestAmount(series([2.25, 2.25, 2.25, 2.25]), S, 112)).toBeNull();
  });

  it("ignores nursing sessions and needs 4 bottle sessions", () => {
    const sessions = groupSessions([
      feed("2026-12-10T00:00:00Z", 2.25),
      feed("2026-12-10T03:00:00Z", null, "breast"),
      feed("2026-12-10T06:00:00Z", 2.25),
      feed("2026-12-10T09:00:00Z", 2.25),
    ]);
    expect(suggestAmount(sessions, S, heavy)).toBeNull();
  });

  it("changes its key when new sessions arrive so dismissals expire", () => {
    const a = suggestAmount(series([2.25, 2.25, 2.25, 2.25]), S, heavy)!;
    const b = suggestAmount(series([2.25, 2.25, 2.25, 2.25, 2.25]), S, heavy)!;
    expect(a.key).not.toBe(b.key);
  });
});
