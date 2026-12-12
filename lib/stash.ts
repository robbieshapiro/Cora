/**
 * Milk stash math. Pure functions, no I/O. All volumes in ml.
 */
import type { MilkBatch } from "./types";
import { breastMilkMlOf, type FeedLike } from "./schedule";

export interface ExpiryRules {
  fridge_days: number;
  freezer_best_days: number;
  freezer_max_days: number;
  thawed_hours: number;
}

export const DEFAULT_RULES: ExpiryRules = {
  fridge_days: 4,
  freezer_best_days: 183,
  freezer_max_days: 365,
  thawed_hours: 24,
};

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

const t = (iso: string | null | undefined) => (iso ? Date.parse(iso) : NaN);
const iso = (ms: number) => new Date(ms).toISOString();

type BatchTimes = Pick<MilkBatch, "location" | "pumped_at" | "thawed_at">;

/** Expiration for a batch given where it is now. */
export function computeExpiresAt(b: BatchTimes, rules: ExpiryRules = DEFAULT_RULES): string {
  const pumped = t(b.pumped_at);
  const hardFreezer = pumped + rules.freezer_max_days * DAY;
  switch (b.location) {
    case "fridge":
      return iso(pumped + rules.fridge_days * DAY);
    case "freezer":
      return iso(hardFreezer);
    case "thawed": {
      const thawed = t(b.thawed_at);
      return iso(Math.min(thawed + rules.thawed_hours * HOUR, hardFreezer));
    }
  }
}

/** Frozen milk past its "best within" window (still usable until hard expiry). */
export function isPastBest(b: MilkBatch, now: Date, rules: ExpiryRules = DEFAULT_RULES): boolean {
  return b.location === "freezer" && now.getTime() >= t(b.pumped_at) + rules.freezer_best_days * DAY;
}

export function isExpired(b: MilkBatch, now: Date): boolean {
  return b.status === "expired" || (b.status === "available" && t(b.expires_at) <= now.getTime());
}

/** Available, unexpired, with milk left. */
export function isUsable(b: MilkBatch, now: Date): boolean {
  return b.status === "available" && b.remaining_ml > 0 && !isExpired(b, now);
}

/** Batches the background check should flip to 'expired'. */
export function findNewlyExpired(batches: MilkBatch[], now: Date): MilkBatch[] {
  return batches.filter((b) => b.status === "available" && t(b.expires_at) <= now.getTime());
}

/** Expired milk waiting for a Discard tap. */
export function expiredBatches(batches: MilkBatch[], now: Date): MilkBatch[] {
  return batches.filter((b) => b.remaining_ml > 0 && isExpired(b, now));
}

/** The order feeds drink from: thawed first, then fridge by soonest expiry. Frozen is never included. */
export function consumptionOrder(batches: MilkBatch[], now: Date): MilkBatch[] {
  return batches
    .filter((b) => isUsable(b, now) && b.location !== "freezer")
    .sort((a, b) => {
      if (a.location !== b.location) return a.location === "thawed" ? -1 : 1;
      return t(a.expires_at) - t(b.expires_at) || t(a.pumped_at) - t(b.pumped_at);
    });
}

export interface Allocation {
  batchId: string;
  amountMl: number;
}

export interface DeductionPlan {
  allocations: Allocation[];
  shortfallMl: number;
}

const EPS = 0.01;

/** FIFO deduction from non-frozen milk. Never touches the freezer. */
export function planDeduction(batches: MilkBatch[], amountMl: number, now: Date): DeductionPlan {
  let need = amountMl;
  const allocations: Allocation[] = [];
  for (const b of consumptionOrder(batches, now)) {
    if (need <= EPS) break;
    const take = Math.min(b.remaining_ml, need);
    if (take > EPS) {
      allocations.push({ batchId: b.id, amountMl: round2(take) });
      need -= take;
    }
  }
  return { allocations, shortfallMl: need > EPS ? round2(need) : 0 };
}

/** Frozen batches offered by the "Thaw from freezer?" prompt, oldest pumped first. */
export function thawCandidates(batches: MilkBatch[], now: Date): MilkBatch[] {
  return batches
    .filter((b) => isUsable(b, now) && b.location === "freezer")
    .sort((a, b) => t(a.pumped_at) - t(b.pumped_at));
}

/** Apply a plan to local batch copies (the DB trigger does the same server-side). */
export function applyAllocations(batches: MilkBatch[], allocations: Allocation[], sign: 1 | -1 = 1): MilkBatch[] {
  const by = new Map(allocations.map((a) => [a.batchId, a.amountMl]));
  return batches.map((b) => {
    const amt = by.get(b.id);
    if (amt == null) return b;
    const remaining = Math.min(b.volume_ml, Math.max(0, round2(b.remaining_ml - sign * amt)));
    const status = b.status === "discarded" ? b.status : remaining <= EPS ? "used" : b.status === "used" ? "available" : b.status;
    return { ...b, remaining_ml: remaining, status };
  });
}

export function moveToFreezer(b: MilkBatch, now: Date, rules: ExpiryRules = DEFAULT_RULES): MilkBatch {
  if (b.location !== "fridge") throw new Error("Only fridge milk can be moved to the freezer");
  if (isExpired(b, now)) throw new Error("Expired milk can't be frozen");
  const next = { ...b, location: "freezer" as const, frozen_at: now.toISOString() };
  return { ...next, expires_at: computeExpiresAt(next, rules) };
}

export function thaw(b: MilkBatch, now: Date, rules: ExpiryRules = DEFAULT_RULES): MilkBatch {
  if (b.location !== "freezer") throw new Error("Only frozen milk can be thawed");
  const next = { ...b, location: "thawed" as const, thawed_at: now.toISOString() };
  return { ...next, expires_at: computeExpiresAt(next, rules) };
}

export function discard(b: MilkBatch): MilkBatch {
  return { ...b, status: "discarded" };
}

// ---------------------------------------------------------------------------
// Intake rate and days of supply
// ---------------------------------------------------------------------------

export interface RateResult {
  mlPerDay: number;
  source: "history" | "fallback";
}

export interface RateOptions {
  windowHours?: number;
  /** Any stretch longer than this with no feeds logged means the window can't be trusted. */
  maxGapHours?: number;
}

/**
 * Average daily breast milk intake over the last 72h. Falls back when history
 * doesn't cover the whole window or has a hole in it (e.g. an import that
 * stopped two days ago), so the headline doesn't wildly overstate supply.
 */
export function dailyBreastMilkRate(
  feeds: FeedLike[],
  now: Date,
  fallbackMlPerDay: number,
  opts: RateOptions = {},
): RateResult {
  const windowHours = opts.windowHours ?? 72;
  const maxGap = (opts.maxGapHours ?? 8) * HOUR;
  const end = now.getTime();
  const start = end - windowHours * HOUR;
  const times = feeds.map((f) => t(f.start_at)).filter((x) => x <= end).sort((a, b) => a - b);
  const fallback: RateResult = { mlPerDay: fallbackMlPerDay, source: "fallback" };
  if (!times.length || times[0] > start) return fallback;

  const inWindow = times.filter((x) => x >= start);
  const points = [start, ...inWindow, end];
  for (let i = 1; i < points.length; i++) {
    if (points[i] - points[i - 1] > maxGap) return fallback;
  }
  const total = feeds
    .filter((f) => {
      const x = t(f.start_at);
      return x >= start && x <= end;
    })
    .reduce((sum, f) => sum + breastMilkMlOf(f), 0);
  return { mlPerDay: total / (windowHours / 24), source: "history" };
}

export type SupplyColor = "green" | "amber" | "red";

export interface Supply {
  usableMl: number;
  fridgeMl: number; // fridge + thawed
  frozenMl: number;
  totalDays: number | null;
  fridgeDays: number | null;
  freezerDays: number | null;
  color: SupplyColor;
}

export function supplyColor(days: number | null): SupplyColor {
  if (days == null) return "green";
  if (days >= 3) return "green";
  if (days >= 1) return "amber";
  return "red";
}

export function daysOfSupply(batches: MilkBatch[], mlPerDay: number, now: Date): Supply {
  const usable = batches.filter((b) => isUsable(b, now));
  const fridgeMl = sum(usable.filter((b) => b.location !== "freezer").map((b) => b.remaining_ml));
  const frozenMl = sum(usable.filter((b) => b.location === "freezer").map((b) => b.remaining_ml));
  const usableMl = fridgeMl + frozenMl;
  const per = (ml: number) => (mlPerDay > 0 ? ml / mlPerDay : null);
  const totalDays = per(usableMl);
  return {
    usableMl,
    fridgeMl,
    frozenMl,
    totalDays,
    fridgeDays: per(fridgeMl),
    freezerDays: per(frozenMl),
    color: supplyColor(totalDays),
  };
}

/** Non-frozen milk expiring within `hours`, soonest first ("Use first"). */
export function expiringSoon(batches: MilkBatch[], now: Date, hours = 24): MilkBatch[] {
  const limit = now.getTime() + hours * HOUR;
  return consumptionOrder(batches, now).filter((b) => t(b.expires_at) <= limit);
}

export interface AtRiskBatch {
  batchId: string;
  atRiskMl: number;
  /** Only fridge milk can still go in the freezer. */
  canFreeze: boolean;
}

export interface ExpiryRisk {
  atRiskMl: number;
  batches: AtRiskBatch[];
}

/**
 * Walk non-frozen milk in FIFO order assuming she drinks continuously at
 * `mlPerDay`. Whatever a batch still holds when it expires is at risk.
 */
export function willExpireBeforeUse(batches: MilkBatch[], mlPerDay: number, now: Date): ExpiryRisk {
  const order = consumptionOrder(batches, now);
  const perMs = mlPerDay / DAY;
  let queuedAhead = 0;
  const out: AtRiskBatch[] = [];
  for (const b of order) {
    const untilExpiry = Math.max(0, t(b.expires_at) - now.getTime());
    const drinkable = perMs * untilExpiry - queuedAhead;
    const consumed = Math.min(Math.max(drinkable, 0), b.remaining_ml);
    const atRisk = round2(b.remaining_ml - consumed);
    if (atRisk > EPS) out.push({ batchId: b.id, atRiskMl: atRisk, canFreeze: b.location === "fridge" });
    // Only what she actually drinks from this batch delays the next one.
    queuedAhead += consumed;
  }
  return { atRiskMl: round2(sum(out.map((x) => x.atRiskMl))), batches: out };
}

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const round2 = (x: number) => Math.round(x * 100) / 100;
