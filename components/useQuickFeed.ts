"use client";
import { useCallback, useMemo } from "react";
import { useCora } from "@/lib/store";
import { formatVolume } from "@/lib/units";

export type FeedKind = "breast_milk" | "formula" | "mixed";
export const KIND_LABEL: Record<FeedKind, string> = { breast_milk: "breast milk", formula: "formula", mixed: "breast milk + formula" };
export const LAST_KIND_KEY = "cora.lastFeedKind";

/** The feed a single tap logs: target amount, last-used type, starting now. */
export function useQuickFeed() {
  const { settings, events, logFeed } = useCora();
  const units = settings?.units ?? "oz";

  const defaults = useMemo(() => {
    const amountMl = settings?.target_amount_ml ?? 0;
    const last = [...events].reverse().find((e) => e.type === "feed" && e.feed_source && e.feed_source !== "breast");
    const kind = ((last?.feed_source as FeedKind | undefined) ??
      (typeof localStorage !== "undefined" ? (localStorage.getItem(LAST_KIND_KEY) as FeedKind | null) : null) ??
      "breast_milk") as FeedKind;
    const lastBm = Number(last?.details?.breast_milk_ml ?? 0);
    const breastMl = kind === "breast_milk" ? amountMl : kind === "mixed" ? Math.min(lastBm || amountMl / 2, amountMl) : 0;
    return { amountMl, kind, breastMl };
  }, [settings, events]);

  const log = useCallback(() => {
    logFeed({ amountMl: defaults.amountMl, source: defaults.kind, breastMilkMl: defaults.breastMl, startAt: new Date() });
  }, [logFeed, defaults]);

  return {
    ...defaults,
    log,
    summary: `${formatVolume(defaults.amountMl, units)} ${KIND_LABEL[defaults.kind]}`,
  };
}
