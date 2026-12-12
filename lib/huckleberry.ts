/**
 * Huckleberry CSV export parsing. Pure: takes parsed CSV records, returns event rows.
 * Columns: Type, Start, End, Duration, Start Condition, Start Location, End Condition, Notes, Logged By
 */
import { fromZonedTime } from "date-fns-tz";
import { ozToMl } from "./units";
import type { EventType, FeedSource } from "./types";

export const HUCKLEBERRY_TZ = "America/New_York";

export interface HuckleberryRow {
  Type: string;
  Start: string;
  End?: string;
  Duration?: string;
  "Start Condition"?: string;
  "Start Location"?: string;
  "End Condition"?: string;
  Notes?: string;
  "Logged By"?: string;
}

export interface ImportedEvent {
  type: EventType;
  start_at: string;
  end_at: string | null;
  amount_ml: number | null;
  feed_source: FeedSource | null;
  breast_side_minutes: { left?: number; right?: number } | null;
  details: Record<string, unknown>;
  import_key: string;
}

export interface ParseResult {
  events: ImportedEvent[];
  skipped: { row: HuckleberryRow; reason: string }[];
}

const clean = (s: string | undefined) => (s ?? "").trim();

/** "2oz" / "0.5oz" / "40ml" / "40 mL" → ml. Returns null when there's no volume. */
export function parseVolumeMl(raw: string | undefined): number | null {
  const s = clean(raw).toLowerCase().replace(/\s+/g, "");
  if (!s) return null;
  const m = s.match(/^(\d+(?:\.\d+)?)(oz|ml)$/);
  if (!m) return null;
  const v = Number(m[1]);
  return Math.round((m[2] === "oz" ? ozToMl(v) : v) * 100) / 100;
}

/** "00:04R" → { side: "right", minutes: 4 }. Huckleberry writes side times as HH:MM. */
export function parseSideTime(raw: string | undefined): { side: "left" | "right"; minutes: number } | null {
  const m = clean(raw).match(/^(\d{1,2}):(\d{2})\s*([LR])$/i);
  if (!m) return null;
  return { side: m[3].toUpperCase() === "L" ? "left" : "right", minutes: Number(m[1]) * 60 + Number(m[2]) };
}

/** "2026-12-10 18:45" in New York local time → ISO UTC. */
export function parseLocalTime(raw: string | undefined, tz = HUCKLEBERRY_TZ): string | null {
  const s = clean(raw);
  if (!s) return null;
  const m = s.match(/^(\d{4}-\d{2}-\d{2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (!m) return null;
  const local = `${m[1]}T${m[2].padStart(2, "0")}:${m[3]}:${m[4] ?? "00"}`;
  return fromZonedTime(local, tz).toISOString();
}

/** "Poo:medium" / "Pee:medium" / "Pee:small, Poo:large" → flags + sizes. */
export function parseDiaperContents(raw: string | undefined) {
  const out: { wet: boolean; dirty: boolean; pee_size?: string; poo_size?: string } = { wet: false, dirty: false };
  for (const part of clean(raw).split(/[,;/]+/)) {
    const [kind, size] = part.split(":").map((x) => x.trim().toLowerCase());
    if (kind === "pee") {
      out.wet = true;
      if (size) out.pee_size = size;
    } else if (kind === "poo" || kind === "poop") {
      out.dirty = true;
      if (size) out.poo_size = size;
    } else if (kind === "both" || kind === "mixed") {
      out.wet = out.dirty = true;
    }
  }
  return out;
}

export function importKey(r: HuckleberryRow): string {
  return ["hb", r.Type, r.Start, r.End, r["Start Condition"], r["Start Location"], r["End Condition"]]
    .map((x) => clean(x))
    .join("|");
}

function sourceFrom(raw: string): FeedSource | null {
  const s = raw.toLowerCase();
  if (s.includes("breast")) return "breast_milk";
  if (s.includes("formula")) return "formula";
  return null;
}

export function parseRow(r: HuckleberryRow, tz = HUCKLEBERRY_TZ): ImportedEvent | { skip: string } {
  const type = clean(r.Type).toLowerCase();
  const start_at = parseLocalTime(r.Start, tz);
  if (!start_at) return { skip: `bad Start "${r.Start}"` };
  const end_at = parseLocalTime(r.End, tz);
  const notes = clean(r.Notes);
  const loggedBy = clean(r["Logged By"]);
  const base = {
    start_at,
    end_at,
    import_key: importKey(r),
    details: {
      source: "huckleberry",
      ...(notes ? { notes } : {}),
      ...(loggedBy ? { huckleberry_logged_by: loggedBy } : {}),
    } as Record<string, unknown>,
  };
  const startCond = clean(r["Start Condition"]);
  const endCond = clean(r["End Condition"]);
  const location = clean(r["Start Location"]).toLowerCase();

  if (type === "feed") {
    if (location === "breast") {
      const sides: { left?: number; right?: number } = {};
      for (const raw of [startCond, endCond]) {
        const p = parseSideTime(raw);
        if (p) sides[p.side] = (sides[p.side] ?? 0) + p.minutes;
      }
      return {
        ...base,
        type: "feed",
        amount_ml: null,
        feed_source: "breast",
        breast_side_minutes: Object.keys(sides).length ? sides : null,
      };
    }
    const amount = parseVolumeMl(endCond);
    const source = sourceFrom(startCond);
    if (amount == null) return { skip: `feed without a volume ("${endCond}")` };
    return {
      ...base,
      type: "feed",
      amount_ml: amount,
      feed_source: source ?? "breast_milk",
      breast_side_minutes: null,
      details: { ...base.details, ...(location ? { location } : {}), ...(source ? {} : { raw_source: startCond }) },
    };
  }

  if (type === "pump") {
    const amount = parseVolumeMl(startCond) ?? parseVolumeMl(endCond);
    return {
      ...base,
      type: "pump",
      amount_ml: amount,
      feed_source: null,
      breast_side_minutes: null,
    };
  }

  if (type === "diaper") {
    const contents = parseDiaperContents(endCond);
    const color = clean(r.Duration).toLowerCase();
    return {
      ...base,
      type: "diaper",
      end_at: null,
      amount_ml: null,
      feed_source: null,
      breast_side_minutes: null,
      details: {
        ...base.details,
        ...contents,
        ...(color ? { color } : {}),
        ...(startCond ? { consistency: startCond.toLowerCase() } : {}),
      },
    };
  }

  if (type === "sleep") {
    return { ...base, type: "sleep", amount_ml: null, feed_source: null, breast_side_minutes: null };
  }

  return { skip: `unsupported type "${r.Type}"` };
}

export function parseRows(rows: HuckleberryRow[], tz = HUCKLEBERRY_TZ): ParseResult {
  const events: ImportedEvent[] = [];
  const skipped: ParseResult["skipped"] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    const res = parseRow(row, tz);
    if ("skip" in res) skipped.push({ row, reason: res.skip });
    else if (seen.has(res.import_key)) skipped.push({ row, reason: "duplicate row" });
    else {
      seen.add(res.import_key);
      events.push(res);
    }
  }
  events.sort((a, b) => Date.parse(a.start_at) - Date.parse(b.start_at));
  return { events, skipped };
}
