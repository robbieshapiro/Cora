"use client";
import { useMemo } from "react";
import { toFeedLike, useCora } from "./store";
import {
  effectiveDailyTargetMl,
  feedStatus,
  feedsPerDay,
  groupSessions,
  nextFeedAt,
  sessionsOnDay,
  suggestAmount,
} from "./schedule";
import {
  consumptionOrder,
  dailyBreastMilkRate,
  daysOfSupply,
  expiredBatches,
  isPastBest,
  thawCandidates,
  expiringSoon,
  willExpireBeforeUse,
} from "./stash";
import type { MilkBatch } from "./types";

/** Everything the dashboard tiles render, computed from store data + the current time. */
export function useDashboard(now: Date) {
  const { events, batches, settings, weights, baby } = useCora();

  return useMemo(() => {
    if (!settings || !baby) return null;
    const feeds = events.filter((e) => e.type === "feed").map(toFeedLike);
    const sessions = groupSessions(feeds, settings.topup_window_min);
    const dueAt = nextFeedAt(sessions, settings);
    const status = feedStatus(dueAt, now);
    const weight = weights.length ? weights[weights.length - 1] : null;
    const suggestion = suggestAmount(sessions, settings, weight?.weight_oz ?? null);

    const today = sessionsOnDay(sessions, now);
    const todayMl = today.reduce((s, x) => s + x.volumeMl, 0);
    const dailyTargetMl = effectiveDailyTargetMl(settings);

    const startOfDay = new Date(now);
    startOfDay.setHours(0, 0, 0, 0);
    const diapers = events.filter((e) => e.type === "diaper");
    const diapersToday = diapers.filter((e) => new Date(e.start_at) >= startOfDay);
    const wet = diapersToday.filter((e) => e.details?.wet).length;
    const dirty = diapersToday.filter((e) => e.details?.dirty).length;
    const lastDirty = [...diapers].reverse().find((e) => e.details?.dirty) ?? null;

    const fallback = settings.daily_target_ml ?? settings.target_amount_ml * feedsPerDay(settings);
    const rate = dailyBreastMilkRate(feeds, now, fallback);
    const supply = daysOfSupply(batches, rate.mlPerDay, now);
    const soon = expiringSoon(batches, now);
    const risk = willExpireBeforeUse(batches, rate.mlPerDay, now);
    const expired = expiredBatches(batches, now);
    const pastBest = batches.filter((b) => b.status === "available" && isPastBest(b, now, settings));

    const lastFeed = feeds.length ? feeds[feeds.length - 1] : null;

    return {
      sessions,
      targetMl: settings.target_amount_ml,
      dueAt,
      status,
      suggestion,
      weight,
      today,
      todayMl,
      dailyTargetMl,
      lastThree: [...sessions].reverse().slice(0, 3),
      wet,
      dirty,
      lastDirty,
      rate,
      supply,
      soon,
      risk,
      expired,
      pastBest,
      lastFeedSource: lastFeed?.feed_source ?? null,
      nonFrozenOrder: consumptionOrder(batches, now),
      thawCandidates: thawCandidates(batches, now),
    };
  }, [events, batches, settings, weights, baby, now]);
}

export type Dashboard = NonNullable<ReturnType<typeof useDashboard>>;

export function sumMl(bs: MilkBatch[]) {
  return bs.reduce((s, b) => s + b.remaining_ml, 0);
}
