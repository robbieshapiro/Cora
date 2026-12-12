import { describe, expect, it } from "vitest";
import {
  applyAllocations,
  computeExpiresAt,
  consumptionOrder,
  daysOfSupply,
  dailyBreastMilkRate,
  DEFAULT_RULES,
  expiredBatches,
  findNewlyExpired,
  isPastBest,
  moveToFreezer,
  planDeduction,
  thaw,
  thawCandidates,
  expiringSoon,
  willExpireBeforeUse,
} from "@/lib/stash";
import type { MilkBatch } from "@/lib/types";
import type { FeedLike } from "@/lib/schedule";

const NOW = new Date("2026-12-12T12:00:00Z");
const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 3_600_000).toISOString();
const daysAgo = (d: number) => hoursAgo(d * 24);

function batch(p: Partial<MilkBatch> & { id: string }): MilkBatch {
  const b: MilkBatch = {
    baby_id: "baby",
    pump_event_id: null,
    volume_ml: 100,
    remaining_ml: p.volume_ml ?? 100,
    pumped_at: hoursAgo(1),
    location: "fridge",
    frozen_at: null,
    thawed_at: null,
    expires_at: "",
    status: "available",
    ...p,
  };
  return { ...b, expires_at: p.expires_at ?? computeExpiresAt(b) };
}

describe("expiration", () => {
  it("fridge: 4 days from pumped", () => {
    const b = batch({ id: "a", pumped_at: "2026-12-10T08:00:00.000Z" });
    expect(b.expires_at).toBe("2026-12-14T08:00:00.000Z");
  });

  it("freezer: hard expiry 12 months from pumped, flagged past best at ~6", () => {
    const b = batch({ id: "a", location: "freezer", pumped_at: "2026-01-01T00:00:00.000Z" });
    expect(b.expires_at).toBe("2027-01-01T00:00:00.000Z");
    expect(isPastBest(b, new Date("2026-06-01T00:00:00Z"))).toBe(false);
    expect(isPastBest(b, new Date("2026-07-15T00:00:00Z"))).toBe(true);
  });

  it("thawed: 24h from thaw, but never past the freezer hard expiry", () => {
    const b = batch({ id: "a", location: "thawed", pumped_at: daysAgo(30), thawed_at: hoursAgo(2) });
    expect(Date.parse(b.expires_at) - NOW.getTime()).toBe(22 * 3_600_000);
    const old = batch({ id: "b", location: "thawed", pumped_at: daysAgo(365 - 0.25), thawed_at: hoursAgo(1) });
    expect(Date.parse(old.expires_at)).toBe(Date.parse(old.pumped_at) + 365 * 86_400_000);
  });

  it("flags available batches past expires_at and lists expired milk for discard", () => {
    const a = batch({ id: "a", pumped_at: daysAgo(5) });
    const b = batch({ id: "b", pumped_at: daysAgo(1) });
    const c = batch({ id: "c", pumped_at: daysAgo(6), status: "expired" });
    expect(findNewlyExpired([a, b, c], NOW).map((x) => x.id)).toEqual(["a"]);
    expect(expiredBatches([a, b, c], NOW).map((x) => x.id)).toEqual(["a", "c"]);
  });
});

describe("move to freezer and thaw", () => {
  it("moving fridge milk to the freezer stops the fridge clock", () => {
    const b = batch({ id: "a", pumped_at: daysAgo(3) });
    const f = moveToFreezer(b, NOW);
    expect(f.location).toBe("freezer");
    expect(f.frozen_at).toBe(NOW.toISOString());
    expect(Date.parse(f.expires_at)).toBe(Date.parse(b.pumped_at) + 365 * 86_400_000);
  });

  it("refuses to freeze thawed or expired milk", () => {
    expect(() => moveToFreezer(batch({ id: "a", location: "thawed", thawed_at: hoursAgo(1) }), NOW)).toThrow();
    expect(() => moveToFreezer(batch({ id: "b", pumped_at: daysAgo(5) }), NOW)).toThrow();
  });

  it("thaw sets a 24h clock", () => {
    const f = batch({ id: "a", location: "freezer", pumped_at: daysAgo(20) });
    const t = thaw(f, NOW);
    expect(t.location).toBe("thawed");
    expect(t.expires_at).toBe(new Date(NOW.getTime() + 24 * 3_600_000).toISOString());
  });

  it("only frozen milk can be thawed", () => {
    expect(() => thaw(batch({ id: "a" }), NOW)).toThrow();
  });

  it("respects edited rules", () => {
    const b = batch({ id: "a", pumped_at: "2026-12-10T00:00:00.000Z" });
    expect(computeExpiresAt(b, { ...DEFAULT_RULES, fridge_days: 3 })).toBe("2026-12-13T00:00:00.000Z");
  });
});

describe("FIFO deduction", () => {
  const thawed = batch({ id: "thawed", location: "thawed", pumped_at: daysAgo(40), thawed_at: hoursAgo(3), volume_ml: 30 });
  const fridgeOld = batch({ id: "fridgeOld", pumped_at: daysAgo(3), volume_ml: 50 });
  const fridgeNew = batch({ id: "fridgeNew", pumped_at: daysAgo(1), volume_ml: 80 });
  const frozen = batch({ id: "frozen", location: "freezer", pumped_at: daysAgo(30), volume_ml: 120 });
  const frozenOlder = batch({ id: "frozenOlder", location: "freezer", pumped_at: daysAgo(60), volume_ml: 90 });
  const all = [fridgeNew, frozen, fridgeOld, thawed, frozenOlder];

  it("orders thawed first, then fridge by soonest expiry, and never frozen", () => {
    expect(consumptionOrder(all, NOW).map((b) => b.id)).toEqual(["thawed", "fridgeOld", "fridgeNew"]);
  });

  it("splits a feed across batches", () => {
    const plan = planDeduction(all, 60, NOW);
    expect(plan.allocations).toEqual([
      { batchId: "thawed", amountMl: 30 },
      { batchId: "fridgeOld", amountMl: 30 },
    ]);
    expect(plan.shortfallMl).toBe(0);
  });

  it("reports a shortfall instead of touching frozen milk", () => {
    const plan = planDeduction(all, 200, NOW);
    expect(plan.allocations.map((a) => a.batchId)).toEqual(["thawed", "fridgeOld", "fridgeNew"]);
    expect(plan.shortfallMl).toBe(40);
  });

  it("offers frozen batches oldest first for the thaw prompt", () => {
    expect(thawCandidates(all, NOW).map((b) => b.id)).toEqual(["frozenOlder", "frozen"]);
  });

  it("thaw then re-plan covers the shortfall from the thawed batch first", () => {
    const thawedOld = thaw(frozenOlder, NOW);
    const next = all.map((b) => (b.id === thawedOld.id ? thawedOld : b));
    const plan = planDeduction(next, 200, NOW);
    expect(plan.shortfallMl).toBe(0);
    expect(plan.allocations[0].batchId).toBe("thawed"); // thawed earlier, expires sooner
    expect(plan.allocations.some((a) => a.batchId === "frozenOlder")).toBe(true);
    expect(plan.allocations.some((a) => a.batchId === "frozen")).toBe(false);
  });

  it("skips expired and used milk", () => {
    const expired = batch({ id: "exp", pumped_at: daysAgo(5) });
    const used = batch({ id: "used", remaining_ml: 0, status: "used" });
    const plan = planDeduction([expired, used, fridgeNew], 10, NOW);
    expect(plan.allocations).toEqual([{ batchId: "fridgeNew", amountMl: 10 }]);
  });

  it("applying and reversing allocations restores batches exactly (Undo)", () => {
    const plan = planDeduction(all, 60, NOW);
    const after = applyAllocations(all, plan.allocations);
    expect(after.find((b) => b.id === "thawed")).toMatchObject({ remaining_ml: 0, status: "used" });
    expect(after.find((b) => b.id === "fridgeOld")?.remaining_ml).toBe(20);
    const undone = applyAllocations(after, plan.allocations, -1);
    expect(undone).toEqual(all);
  });
});

describe("daily rate", () => {
  const bm = (h: number, ml: number, source: FeedLike["feed_source"] = "breast_milk"): FeedLike => ({
    id: `${h}`,
    start_at: hoursAgo(h),
    amount_ml: ml,
    feed_source: source,
  });
  const every3h = (ml: number, hours = 78) => Array.from({ length: hours / 3 }, (_, i) => bm(i * 3 + 1, ml));

  it("averages breast milk over the last 72h", () => {
    const r = dailyBreastMilkRate(every3h(60), NOW, 999);
    expect(r.source).toBe("history");
    expect(r.mlPerDay).toBeCloseTo(480);
  });

  it("ignores formula", () => {
    const feeds = every3h(60).map((f, i) => (i % 2 ? { ...f, feed_source: "formula" as const } : f));
    expect(dailyBreastMilkRate(feeds, NOW, 999).mlPerDay).toBeCloseTo(240);
  });

  it("falls back with less than 72h of history", () => {
    const r = dailyBreastMilkRate(every3h(60, 30), NOW, 500);
    expect(r).toEqual({ mlPerDay: 500, source: "fallback" });
  });

  it("falls back when there's a gap (stale import)", () => {
    const feeds = every3h(60, 120).filter((f) => Date.parse(f.start_at) < NOW.getTime() - 40 * 3_600_000);
    expect(dailyBreastMilkRate(feeds, NOW, 500).source).toBe("fallback");
  });
});

describe("days of supply", () => {
  const b = [
    batch({ id: "f", volume_ml: 240, pumped_at: hoursAgo(5) }),
    batch({ id: "t", location: "thawed", volume_ml: 60, pumped_at: daysAgo(10), thawed_at: hoursAgo(1) }),
    batch({ id: "z", location: "freezer", volume_ml: 900, pumped_at: daysAgo(10) }),
    batch({ id: "x", volume_ml: 500, pumped_at: daysAgo(5) }), // expired, ignored
    batch({ id: "u", volume_ml: 50, remaining_ml: 0, status: "used" }),
  ];

  it("totals usable milk and splits fridge vs freezer", () => {
    const s = daysOfSupply(b, 300, NOW);
    expect(s.usableMl).toBe(1200);
    expect(s.totalDays).toBeCloseTo(4);
    expect(s.fridgeDays).toBeCloseTo(1);
    expect(s.freezerDays).toBeCloseTo(3);
    expect(s.color).toBe("green");
  });

  it("colors amber 1-3 days and red under 1", () => {
    expect(daysOfSupply(b, 600, NOW).color).toBe("amber");
    expect(daysOfSupply(b, 1300, NOW).color).toBe("red");
  });

  it("returns null days with no intake", () => {
    expect(daysOfSupply(b, 0, NOW).totalDays).toBeNull();
  });
});

describe("use first", () => {
  it("lists non-frozen milk expiring within 24h", () => {
    const soon = batch({ id: "soon", pumped_at: hoursAgo(80) });
    const later = batch({ id: "later", pumped_at: hoursAgo(10) });
    expect(expiringSoon([soon, later], NOW).map((x) => x.id)).toEqual(["soon"]);
  });
});

describe("will expire before use", () => {
  it("flags fridge milk she can't drink in time", () => {
    // 240 ml/day. Batch A: 300 ml, expires in 1 day → 60 ml at risk.
    const a = batch({ id: "a", volume_ml: 300, pumped_at: daysAgo(3) });
    const r = willExpireBeforeUse([a], 240, NOW);
    expect(r.atRiskMl).toBeCloseTo(60);
    expect(r.batches[0]).toMatchObject({ batchId: "a", canFreeze: true });
  });

  it("accounts for milk queued ahead in FIFO order", () => {
    // A: 200 ml expires in 1 day. B: 400 ml expires in 2 days. Rate 240/day.
    // A fully drunk by ~0.83d. B gets 480-200 = 280 ml before expiry → 120 at risk.
    const a = batch({ id: "a", volume_ml: 200, pumped_at: daysAgo(3) });
    const b = batch({ id: "b", volume_ml: 400, pumped_at: daysAgo(2) });
    const r = willExpireBeforeUse([b, a], 240, NOW);
    expect(r.batches).toEqual([{ batchId: "b", atRiskMl: 120, canFreeze: true }]);
  });

  it("milk tossed at expiry doesn't delay the next batch", () => {
    // A: 500 ml expires in 1 day (260 at risk). B starts at day 1, gets 240 before day 2.
    const a = batch({ id: "a", volume_ml: 500, pumped_at: daysAgo(3) });
    const b = batch({ id: "b", volume_ml: 240, pumped_at: daysAgo(2) });
    const r = willExpireBeforeUse([a, b], 240, NOW);
    expect(r.batches).toEqual([{ batchId: "a", atRiskMl: 260, canFreeze: true }]);
  });

  it("thawed milk at risk can't be frozen", () => {
    const t = batch({ id: "t", location: "thawed", volume_ml: 200, pumped_at: daysAgo(9), thawed_at: hoursAgo(20) });
    const r = willExpireBeforeUse([t], 240, NOW);
    expect(r.batches[0]).toMatchObject({ canFreeze: false });
    expect(r.atRiskMl).toBeCloseTo(160);
  });

  it("nothing at risk when she'll drink it in time, and frozen is ignored", () => {
    const a = batch({ id: "a", volume_ml: 100, pumped_at: hoursAgo(2) });
    const z = batch({ id: "z", location: "freezer", volume_ml: 5000, pumped_at: daysAgo(2) });
    expect(willExpireBeforeUse([a, z], 240, NOW).atRiskMl).toBe(0);
  });
});
