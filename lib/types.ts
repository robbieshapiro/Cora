import type { Units } from "./units";

export type EventType = "feed" | "pump" | "diaper" | "sleep";
export type FeedSource = "breast_milk" | "formula" | "breast" | "mixed";

export interface CoraEvent {
  id: string;
  baby_id: string;
  type: EventType;
  start_at: string;
  end_at: string | null;
  amount_ml: number | null;
  feed_source: FeedSource | null;
  breast_side_minutes: { left?: number; right?: number } | null;
  details: Record<string, unknown>;
  logged_by: string | null;
  device: string | null;
  import_key?: string | null;
  created_at?: string;
}

export type BatchLocation = "fridge" | "freezer" | "thawed";
export type BatchStatus = "available" | "used" | "expired" | "discarded";

export interface MilkBatch {
  id: string;
  baby_id: string;
  pump_event_id: string | null;
  volume_ml: number;
  remaining_ml: number;
  pumped_at: string;
  location: BatchLocation;
  frozen_at: string | null;
  thawed_at: string | null;
  expires_at: string;
  status: BatchStatus;
}

export interface MilkConsumption {
  id: string;
  baby_id: string;
  feed_event_id: string;
  batch_id: string;
  amount_ml: number;
}

export interface Settings {
  baby_id: string;
  interval_min: number;
  max_interval_min: number;
  target_amount_ml: number;
  daily_target_ml: number | null;
  night_start: string; // "21:00:00"
  night_end: string;
  units: Units;
  topup_window_min: number;
  fridge_days: number;
  freezer_best_days: number;
  freezer_max_days: number;
  thawed_hours: number;
}

export interface Baby {
  id: string;
  household_id: string;
  name: string;
  birth_date: string;
}

export interface Weight {
  id: string;
  baby_id: string;
  date: string;
  weight_oz: number;
}

/** Postgres numeric columns arrive as strings; normalize them. */
export function num(v: unknown): number {
  return typeof v === "number" ? v : v == null ? 0 : Number(v);
}

export function numOrNull(v: unknown): number | null {
  return v == null ? null : num(v);
}
