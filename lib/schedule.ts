/**
 * Feeding schedule math. Pure functions, no I/O.
 *
 * Follow your pediatrician's guidance. This only does math on the numbers entered.
 */
import { ML_PER_OZ, OZ_STEP_ML } from "./units";

export interface FeedLike {
  id: string;
  start_at: string;
  amount_ml: number | null;
  feed_source: "breast_milk" | "formula" | "breast" | "mixed" | null;
  /** For mixed bottles: how much of amount_ml was breast milk. */
  breast_milk_ml?: number | null;
}

export interface FeedSession {
  start: Date;
  feeds: FeedLike[];
  /** Total bottle volume across the session (nursing contributes 0). */
  volumeMl: number;
  breastMilkMl: number;
  /** True if any row in the session had a measured volume. */
  hasVolume: boolean;
}

export interface ScheduleSettings {
  interval_min: number;
  max_interval_min: number;
  target_amount_ml: number;
  daily_target_ml?: number | null;
  topup_window_min?: number;
}

const MIN = 60_000;

/** Breast milk portion of one feed row. */
export function breastMilkMlOf(f: FeedLike): number {
  const amt = f.amount_ml ?? 0;
  if (f.feed_source === "breast_milk") return amt;
  if (f.feed_source === "mixed") return Math.min(f.breast_milk_ml ?? 0, amt);
  return 0;
}

/**
 * Group feed rows into sessions. A row that starts within `windowMin` of the
 * current session's first row joins it (breast milk then a formula top-up).
 */
export function groupSessions(feeds: FeedLike[], windowMin = 20): FeedSession[] {
  const sorted = [...feeds].sort((a, b) => Date.parse(a.start_at) - Date.parse(b.start_at));
  const sessions: FeedSession[] = [];
  for (const f of sorted) {
    const t = new Date(f.start_at);
    const cur = sessions[sessions.length - 1];
    if (cur && t.getTime() - cur.start.getTime() <= windowMin * MIN) {
      cur.feeds.push(f);
      cur.volumeMl += f.amount_ml ?? 0;
      cur.breastMilkMl += breastMilkMlOf(f);
      cur.hasVolume ||= f.amount_ml != null && f.amount_ml > 0;
    } else {
      sessions.push({
        start: t,
        feeds: [f],
        volumeMl: f.amount_ml ?? 0,
        breastMilkMl: breastMilkMlOf(f),
        hasVolume: f.amount_ml != null && f.amount_ml > 0,
      });
    }
  }
  return sessions;
}

/** Next feed = last session start + target interval, never further out than the max interval. */
export function nextFeedAt(sessions: FeedSession[], s: ScheduleSettings): Date | null {
  const last = sessions[sessions.length - 1];
  if (!last) return null;
  const gap = Math.min(s.interval_min, s.max_interval_min);
  return new Date(last.start.getTime() + gap * MIN);
}

export type FeedState = "none" | "upcoming" | "due" | "overdue";

export interface FeedStatus {
  state: FeedState;
  /** Minutes until due (positive) or past due (negative). */
  minutes: number;
  label: string;
}

/** Window after the due time that still reads "Due now" (amber) before turning red. */
export const DUE_GRACE_MIN = 15;

export function feedStatus(dueAt: Date | null, now: Date): FeedStatus {
  if (!dueAt) return { state: "none", minutes: 0, label: "Log first feed" };
  const diffMin = Math.round((dueAt.getTime() - now.getTime()) / MIN);
  if (diffMin > 0) return { state: "upcoming", minutes: diffMin, label: `in ${formatDuration(diffMin)}` };
  const late = -diffMin;
  if (late <= DUE_GRACE_MIN) return { state: "due", minutes: diffMin, label: "Due now" };
  return { state: "overdue", minutes: diffMin, label: `Overdue ${formatDuration(late)}` };
}

export function formatDuration(totalMin: number): string {
  const m = Math.max(0, Math.round(totalMin));
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (h === 0) return `${r}m`;
  if (r === 0) return `${h}h`;
  return `${h}h ${r}m`;
}

export const feedsPerDay = (s: Pick<ScheduleSettings, "interval_min">) => 1440 / s.interval_min;

/**
 * Per-feed ceiling: ~2.5 oz per lb per day, capped at 32 oz/day, spread over
 * the feeds implied by the target interval. Returns ml, or null without a weight.
 */
export function perFeedCeilingMl(weightOz: number | null, s: ScheduleSettings): number | null {
  if (!weightOz || weightOz <= 0) return null;
  const dailyOz = Math.min((weightOz / 16) * 2.5, 32);
  return (dailyOz / feedsPerDay(s)) * ML_PER_OZ;
}

/** Daily target to show on the progress bar: explicit daily target, else per-feed target × feeds/day. */
export function effectiveDailyTargetMl(s: ScheduleSettings): number {
  return s.daily_target_ml && s.daily_target_ml > 0 ? s.daily_target_ml : s.target_amount_ml * feedsPerDay(s);
}

export interface AmountSuggestion {
  kind: "increase" | "decrease";
  fromMl: number;
  toMl: number;
  reason: string;
  /** Identifies this suggestion so a dismissal can stick until new data arrives. */
  key: string;
}

const FINISHED_TOLERANCE_ML = 1;
const LEFTOVER_THRESHOLD_ML = 0.5 * ML_PER_OZ;

/**
 * Look at the last 4 bottle sessions. Offered amount isn't tracked, so
 * "finished" means drank at least the target and "left over" means target minus drank.
 */
export function suggestAmount(
  sessions: FeedSession[],
  s: ScheduleSettings,
  weightOz: number | null,
  window = 4,
): AmountSuggestion | null {
  const recent = sessions.filter((x) => x.hasVolume).slice(-window);
  if (recent.length < window) return null;
  const target = s.target_amount_ml;
  const finished = recent.filter((x) => x.volumeMl >= target - FINISHED_TOLERANCE_ML).length;
  const leftover = recent.filter((x) => target - x.volumeMl > LEFTOVER_THRESHOLD_ML).length;
  const majority = Math.ceil(window * 0.75); // 3 of 4
  const key = `${recent[recent.length - 1].start.toISOString()}|${target.toFixed(1)}`;

  if (finished >= majority) {
    const to = target + OZ_STEP_ML;
    const ceiling = perFeedCeilingMl(weightOz, s);
    if (ceiling != null && to > ceiling + 0.5) return null;
    if ((to * feedsPerDay(s)) / ML_PER_OZ > 32) return null;
    return { kind: "increase", fromMl: target, toMl: to, reason: `She finished ${finished} of the last ${window}.`, key };
  }
  if (leftover >= majority) {
    const to = target - OZ_STEP_ML;
    if (to <= 0) return null;
    return {
      kind: "decrease",
      fromMl: target,
      toMl: to,
      reason: `She left more than 0.5 oz on ${leftover} of the last ${window}.`,
      key,
    };
  }
  return null;
}

/** Sessions whose start falls on the same local calendar day as `now`. */
export function sessionsOnDay(sessions: FeedSession[], now: Date): FeedSession[] {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  return sessions.filter((x) => x.start >= start && x.start < end);
}
