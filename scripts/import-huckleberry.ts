/**
 * Load a Huckleberry CSV export into `events`.
 *
 *   npm run import:huckleberry -- path/to/export.csv [--baby <uuid>] [--dry-run]
 *
 * Needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local.
 * Safe to re-run: each row has an import_key, and rows already in the database are skipped.
 * Pump rows become events only. Enter the real fridge/freezer stash on the Starting Stash screen.
 */
import { readFileSync } from "node:fs";
import { parse } from "csv-parse/sync";
import { config } from "dotenv";
import { createClient } from "@supabase/supabase-js";
import { parseRows, type HuckleberryRow } from "../lib/huckleberry";
import { groupSessions } from "../lib/schedule";

config({ path: ".env.local" });
config();

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : undefined;
}

async function main() {
  const file = process.argv.slice(2).find((a) => !a.startsWith("--") && a !== arg("baby"));
  if (!file) throw new Error("Usage: npm run import:huckleberry -- export.csv [--baby <uuid>] [--dry-run]");
  const dryRun = process.argv.includes("--dry-run");

  const rows: HuckleberryRow[] = parse(readFileSync(file), { columns: true, skip_empty_lines: true, bom: true });
  const { events, skipped } = parseRows(rows);

  const counts = events.reduce<Record<string, number>>((m, e) => ((m[e.type] = (m[e.type] ?? 0) + 1), m), {});
  const sessions = groupSessions(events.filter((e) => e.type === "feed").map((e, i) => ({ ...e, id: String(i) })));
  console.log(`Parsed ${rows.length} rows → ${events.length} events`, counts);
  console.log(`Feed rows form ${sessions.length} sessions after merging top-ups`);
  if (events.length) console.log(`Range: ${events[0].start_at} → ${events[events.length - 1].start_at}`);
  for (const s of skipped) console.warn(`  skipped (${s.reason}):`, JSON.stringify(s.row));
  if (dryRun) return;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local");
  const db = createClient(url, key, { auth: { persistSession: false } });

  let babyId = arg("baby");
  if (!babyId) {
    const { data, error } = await db.from("babies").select("id, name");
    if (error) throw error;
    if (data.length !== 1) throw new Error(`Found ${data.length} babies; pass --baby <uuid>`);
    babyId = data[0].id;
    console.log(`Importing into ${data[0].name} (${babyId})`);
  }

  const rowsToInsert = events.map((e) => ({ ...e, baby_id: babyId, device: "huckleberry-import", logged_by: null }));
  let inserted = 0;
  for (let i = 0; i < rowsToInsert.length; i += 500) {
    const chunk = rowsToInsert.slice(i, i + 500);
    const { data, error } = await db
      .from("events")
      .upsert(chunk, { onConflict: "baby_id,import_key", ignoreDuplicates: true })
      .select("id");
    if (error) throw error;
    inserted += data?.length ?? 0;
  }
  console.log(`Inserted ${inserted} new events (${events.length - inserted} were already there).`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
