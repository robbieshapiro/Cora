"use client";
/**
 * Offline-first write queue. Every write is an idempotent op (upsert by id,
 * update by id, delete by id) persisted to localStorage and flushed in order.
 * The UI applies each op optimistically, so logging works with no signal.
 */
import { supabase } from "./supabase";

export type Table = "events" | "milk_batches" | "milk_consumption" | "settings" | "weights" | "babies";

export type Op =
  | { kind: "upsert"; table: Table; row: Record<string, unknown>; onConflict?: string }
  | { kind: "update"; table: Table; id: string; patch: Record<string, unknown>; idColumn?: string }
  | { kind: "delete"; table: Table; id: string; idColumn?: string };

interface Queued {
  qid: string;
  op: Op;
  tries: number;
}

const KEY = "cora.queue.v1";

function load(): Queued[] {
  if (typeof localStorage === "undefined") return [];
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "[]");
  } catch {
    return [];
  }
}

function save(q: Queued[]) {
  localStorage.setItem(KEY, JSON.stringify(q));
}

type Listener = (pending: number, error: string | null) => void;
const listeners = new Set<Listener>();
let lastError: string | null = null;
let flushing = false;

function notify() {
  const n = load().length;
  listeners.forEach((l) => l(n, lastError));
}

export function onQueueChange(l: Listener) {
  listeners.add(l);
  l(load().length, lastError);
  return () => listeners.delete(l);
}

export function enqueue(ops: Op[]) {
  const q = load();
  for (const op of ops) q.push({ qid: crypto.randomUUID(), op, tries: 0 });
  save(q);
  notify();
  void flush();
}

function isNetworkError(e: unknown) {
  const msg = String((e as { message?: string })?.message ?? e);
  return /fetch|network|Failed to fetch|Load failed|timeout/i.test(msg);
}

async function run(op: Op) {
  const db = supabase();
  if (op.kind === "upsert") {
    const { error } = await db.from(op.table).upsert(op.row, { onConflict: op.onConflict ?? "id" });
    if (error) throw error;
  } else if (op.kind === "update") {
    const { error } = await db.from(op.table).update(op.patch).eq(op.idColumn ?? "id", op.id);
    if (error) throw error;
  } else {
    const { error } = await db.from(op.table).delete().eq(op.idColumn ?? "id", op.id);
    if (error) throw error;
  }
}

export async function flush(): Promise<void> {
  if (flushing || (typeof navigator !== "undefined" && !navigator.onLine)) return;
  flushing = true;
  try {
    for (;;) {
      const q = load();
      const head = q[0];
      if (!head) break;
      try {
        await run(head.op);
        save(load().filter((x) => x.qid !== head.qid));
        lastError = null;
      } catch (e) {
        if (isNetworkError(e)) {
          lastError = null;
          break; // try again on reconnect
        }
        // A real database error (bad row, RLS). Retry a few times, then drop it so the queue never jams.
        head.tries += 1;
        lastError = (e as { message?: string })?.message ?? "Sync error";
        console.error("Sync op failed", head.op, e);
        save(head.tries >= 3 ? load().filter((x) => x.qid !== head.qid) : load().map((x) => (x.qid === head.qid ? head : x)));
        if (head.tries < 3) break;
      }
      notify();
    }
  } finally {
    flushing = false;
    notify();
  }
}

if (typeof window !== "undefined") {
  window.addEventListener("online", () => void flush());
  setInterval(() => void flush(), 15_000);
}
