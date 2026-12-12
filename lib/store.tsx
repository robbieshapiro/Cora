"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "./supabase";
import { enqueue, flush, onQueueChange, type Op, type Table } from "./sync";
import { num, numOrNull, type Baby, type CoraEvent, type MilkBatch, type MilkConsumption, type Settings, type Weight } from "./types";
import {
  applyAllocations,
  computeExpiresAt,
  discard as discardBatchFn,
  moveToFreezer as moveToFreezerFn,
  planDeduction,
  thaw as thawFn,
  type Allocation,
} from "./stash";
import type { FeedLike } from "./schedule";
import { formatVolume } from "./units";
import { demoData, demoEnabled, DEMO_KEY } from "./demo";

export type Status = "loading" | "signedOut" | "noHousehold" | "ready" | "error";
export type SyncState = "synced" | "pending" | "offline" | "error";

export interface Toast {
  id: string;
  message: string;
  undo?: () => void;
  until: number;
}

export interface FeedInput {
  amountMl: number;
  source: "breast_milk" | "formula" | "mixed";
  breastMilkMl: number; // breast milk portion (== amount for breast_milk, 0 for formula)
  startAt: Date;
  thawBatchId?: string | null;
}

interface Store {
  status: Status;
  error: string | null;
  session: Session | null;
  baby: Baby | null;
  settings: Settings | null;
  events: CoraEvent[];
  batches: MilkBatch[];
  weights: Weight[];
  sync: SyncState;
  pending: number;
  toast: Toast | null;
  device: string;
  dismissToast: () => void;
  refresh: () => Promise<void>;
  signOut: () => Promise<void>;
  createHousehold: (babyName: string, birthDate: string) => Promise<void>;
  logFeed: (f: FeedInput) => void;
  logPump: (p: { amountMl: number; location: "fridge" | "freezer"; pumpedAt: Date }) => void;
  logDiaper: (d: { wet: boolean; dirty: boolean; color?: string; consistency?: string; at?: Date }) => void;
  moveToFreezer: (batchId: string) => void;
  thawBatch: (batchId: string) => void;
  discardBatch: (batchId: string) => void;
  addStartingStash: (rows: { amountMl: number; location: "fridge" | "freezer"; pumpedAt: Date }[]) => void;
  updateSettings: (patch: Partial<Settings>) => void;
  addWeight: (weightOz: number, date: string) => void;
  invite: (email: string) => Promise<void>;
  consumptions: MilkConsumption[];
  updateFeed: (id: string, f: Omit<FeedInput, "thawBatchId">) => void;
  updateDiaper: (id: string, d: { wet: boolean; dirty: boolean; color?: string | null; consistency?: string | null; startAt: Date }) => void;
  updatePump: (id: string, p: { amountMl: number; startAt: Date }) => void;
  deleteEvent: (id: string) => void;
}

const Ctx = createContext<Store | null>(null);

export function useCora(): Store {
  const s = useContext(Ctx);
  if (!s) throw new Error("useCora outside CoraProvider");
  return s;
}

const HISTORY_DAYS = 21;

function normEvent(r: Record<string, unknown>): CoraEvent {
  return { ...(r as unknown as CoraEvent), amount_ml: numOrNull(r.amount_ml), details: (r.details as Record<string, unknown>) ?? {} };
}
function normBatch(r: Record<string, unknown>): MilkBatch {
  return { ...(r as unknown as MilkBatch), volume_ml: num(r.volume_ml), remaining_ml: num(r.remaining_ml) };
}
function normSettings(r: Record<string, unknown>): Settings {
  const s = r as unknown as Settings;
  return {
    ...s,
    target_amount_ml: num(s.target_amount_ml),
    daily_target_ml: numOrNull(s.daily_target_ml),
    fridge_days: num(s.fridge_days),
  };
}
function normConsumption(r: Record<string, unknown>): MilkConsumption {
  return { ...(r as unknown as MilkConsumption), amount_ml: num(r.amount_ml) };
}
function normWeight(r: Record<string, unknown>): Weight {
  return { ...(r as unknown as Weight), weight_oz: num(r.weight_oz) };
}

export function toFeedLike(e: CoraEvent): FeedLike {
  return {
    id: e.id,
    start_at: e.start_at,
    amount_ml: e.amount_ml,
    feed_source: e.feed_source,
    breast_milk_ml: numOrNull(e.details?.breast_milk_ml),
  };
}

function detectDevice(): string {
  if (typeof navigator === "undefined") return "web";
  const saved = localStorage.getItem("cora.device");
  if (saved) return saved;
  const ua = navigator.userAgent;
  if (/iPhone/.test(ua)) return "iphone";
  if (/iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return "ipad";
  return "web";
}

function upsertById<T extends { id: string }>(list: T[], row: T): T[] {
  const i = list.findIndex((x) => x.id === row.id);
  if (i === -1) return [...list, row];
  const next = list.slice();
  next[i] = { ...list[i], ...row };
  return next;
}

export function CoraProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>("loading");
  const [error, setError] = useState<string | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  // Open mode: no sign-in required. Data loads as the anon role once we know whether a session exists.
  const [authChecked, setAuthChecked] = useState(false);
  const [baby, setBaby] = useState<Baby | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [events, setEvents] = useState<CoraEvent[]>([]);
  const [batches, setBatches] = useState<MilkBatch[]>([]);
  const [weights, setWeights] = useState<Weight[]>([]);
  const [consumptions, setConsumptions] = useState<MilkConsumption[]>([]);
  const consumptionsRef = useRef(consumptions);
  consumptionsRef.current = consumptions;
  const eventsRef = useRef<CoraEvent[]>([]);
  const [pending, setPending] = useState(0);
  const [queueError, setQueueError] = useState<string | null>(null);
  const [online, setOnline] = useState(true);
  const [realtimeUp, setRealtimeUp] = useState(false);
  const [toast, setToast] = useState<Toast | null>(null);
  const [device, setDevice] = useState("web");
  const demo = useRef(false);
  const batchesRef = useRef(batches);
  batchesRef.current = batches;
  eventsRef.current = events;

  // ---- auth --------------------------------------------------------------
  useEffect(() => {
    setDevice(detectDevice());
    if (demoEnabled()) {
      demo.current = true;
      const d = demoData();
      setBaby(d.baby);
      setSettings(d.settings);
      setEvents(d.events);
      setBatches(d.batches);
      setWeights(d.weights);
      setStatus("ready");
      return;
    }
    let db;
    try {
      db = supabase();
    } catch (e) {
      setError((e as Error).message);
      setStatus("error");
      return;
    }
    db.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setAuthChecked(true);
    });
    const { data: sub } = db.auth.onAuthStateChange((_evt, s) => {
      setSession(s);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  // ---- load --------------------------------------------------------------
  const load = useCallback(async () => {
    if (!authChecked || demo.current) return;
    const db = supabase();
    try {
      if (session) await db.rpc("claim_invites").then(() => {}, () => {});
      const { data: babies, error: be } = await db.from("babies").select("*").order("created_at").limit(1);
      if (be) throw be;
      const b = babies?.[0] as Baby | undefined;
      if (!b) {
        setStatus("noHousehold");
        return;
      }
      setBaby(b);
      const since = new Date(Date.now() - HISTORY_DAYS * 86_400_000).toISOString();
      const recentCutoff = new Date(Date.now() - 2 * 86_400_000).toISOString();
      const [s, ev, mb, w, mc] = await Promise.all([
        db.from("settings").select("*").eq("baby_id", b.id).single(),
        db.from("events").select("*").eq("baby_id", b.id).gte("start_at", since).order("start_at"),
        db
          .from("milk_batches")
          .select("*")
          .eq("baby_id", b.id)
          .or(`status.in.(available,expired),updated_at.gte.${recentCutoff}`),
        db.from("weights").select("*").eq("baby_id", b.id).order("date"),
        db.from("milk_consumption").select("*").eq("baby_id", b.id).gte("created_at", since),
      ]);
      for (const r of [s, ev, mb, w, mc]) if (r.error) throw r.error;
      setConsumptions((mc.data ?? []).map(normConsumption));
      setSettings(normSettings(s.data!));
      setEvents((ev.data ?? []).map(normEvent));
      setBatches((mb.data ?? []).map(normBatch));
      setWeights((w.data ?? []).map(normWeight));
      setStatus("ready");
      setError(null);
    } catch (e) {
      console.error(e);
      // Keep showing what we have if this was a background refresh.
      setStatus((prev) => (prev === "ready" ? prev : "error"));
      setError((e as Error).message ?? "Couldn't load");
    }
  }, [session, authChecked]);

  useEffect(() => {
    void load();
  }, [load]);

  // ---- realtime ----------------------------------------------------------
  useEffect(() => {
    if (!baby || demo.current) return;
    const db = supabase();
    const filter = `baby_id=eq.${baby.id}`;
    const handlers: Record<string, (row: Record<string, unknown>) => void> = {
      events: (r) => setEvents((l) => upsertById(l, normEvent(r)).sort((a, b) => a.start_at.localeCompare(b.start_at))),
      milk_batches: (r) => setBatches((l) => upsertById(l, normBatch(r))),
      weights: (r) => setWeights((l) => upsertById(l, normWeight(r)).sort((a, b) => a.date.localeCompare(b.date))),
      settings: (r) => setSettings(normSettings(r)),
      milk_consumption: (r) => setConsumptions((l) => upsertById(l, normConsumption(r))),
    };
    const removers: Record<string, (id: string) => void> = {
      events: (id) => setEvents((l) => l.filter((x) => x.id !== id)),
      milk_batches: (id) => setBatches((l) => l.filter((x) => x.id !== id)),
      weights: (id) => setWeights((l) => l.filter((x) => x.id !== id)),
      milk_consumption: (id) => setConsumptions((l) => l.filter((x) => x.id !== id)),
    };
    let ch = db.channel(`cora-${baby.id}`);
    for (const table of Object.keys(handlers)) {
      ch = ch
        .on("postgres_changes", { event: "INSERT", schema: "public", table, filter }, (p) => handlers[table](p.new))
        .on("postgres_changes", { event: "UPDATE", schema: "public", table, filter }, (p) => handlers[table](p.new));
      if (removers[table]) {
        // Deletes under RLS only carry the primary key, so they can't be filtered by baby.
        ch = ch.on("postgres_changes", { event: "DELETE", schema: "public", table }, (p) => {
          const id = (p.old as { id?: string }).id;
          if (id) removers[table](id);
        });
      }
    }
    ch.subscribe((st) => {
      setRealtimeUp(st === "SUBSCRIBED");
      // After a reconnect, catch anything missed while the socket was down.
      if (st === "SUBSCRIBED") void load();
    });
    return () => {
      void db.removeChannel(ch);
    };
  }, [baby, load]);

  // ---- connectivity + queue ---------------------------------------------
  useEffect(() => {
    const up = () => {
      setOnline(true);
      void flush();
      void load();
    };
    const down = () => setOnline(false);
    setOnline(navigator.onLine);
    window.addEventListener("online", up);
    window.addEventListener("offline", down);
    const vis = () => {
      if (document.visibilityState === "visible") {
        void flush();
        void load();
      }
    };
    document.addEventListener("visibilitychange", vis);
    const off = onQueueChange((n, err) => {
      setPending(n);
      setQueueError(err);
    });
    return () => {
      window.removeEventListener("online", up);
      window.removeEventListener("offline", down);
      document.removeEventListener("visibilitychange", vis);
      off();
    };
  }, [load]);

  const sync: SyncState = demo.current ? "synced" : !online ? "offline" : queueError ? "error" : pending > 0 || !realtimeUp ? "pending" : "synced";

  // ---- local apply -------------------------------------------------------
  const apply = useCallback((ops: Op[]) => {
    for (const op of ops) {
      const t: Table = op.table;
      if (op.kind === "upsert") {
        if (t === "events") setEvents((l) => upsertById(l, normEvent(op.row)).sort((a, b) => a.start_at.localeCompare(b.start_at)));
        if (t === "milk_batches") setBatches((l) => upsertById(l, normBatch(op.row)));
        if (t === "weights") setWeights((l) => upsertById(l, normWeight(op.row)).sort((a, b) => a.date.localeCompare(b.date)));
        if (t === "milk_consumption") {
          const c = normConsumption(op.row);
          if (!consumptionsRef.current.some((x) => x.id === c.id)) {
            setBatches((l) => applyAllocations(l, [{ batchId: c.batch_id, amountMl: c.amount_ml }]));
          }
          consumptionsRef.current = upsertById(consumptionsRef.current, c);
          setConsumptions(consumptionsRef.current);
        }
      } else if (op.kind === "update") {
        if (t === "events") setEvents((l) => l.map((e) => (e.id === op.id ? normEvent({ ...e, ...op.patch }) : e)).sort((a, b) => a.start_at.localeCompare(b.start_at)));
        if (t === "milk_batches") setBatches((l) => l.map((b) => (b.id === op.id ? { ...b, ...(op.patch as Partial<MilkBatch>) } : b)));
        if (t === "settings") setSettings((s) => (s ? { ...s, ...(op.patch as Partial<Settings>) } : s));
      } else {
        if (t === "events") setEvents((l) => l.filter((x) => x.id !== op.id));
        if (t === "milk_batches") setBatches((l) => l.filter((x) => x.id !== op.id));
        if (t === "milk_consumption") {
          const c = consumptionsRef.current.find((x) => x.id === op.id);
          if (c) setBatches((l) => applyAllocations(l, [{ batchId: c.batch_id, amountMl: c.amount_ml }], -1));
          consumptionsRef.current = consumptionsRef.current.filter((x) => x.id !== op.id);
          setConsumptions(consumptionsRef.current);
        }
      }
    }
  }, []);

  const commit = useCallback(
    (ops: Op[]) => {
      apply(ops);
      if (!demo.current) enqueue(ops);
    },
    [apply],
  );

  const showToast = useCallback((message: string, undo?: () => void) => {
    setToast({ id: crypto.randomUUID(), message, undo, until: Date.now() + 10_000 });
  }, []);

  const userId = session?.user.id ?? null;
  const units = settings?.units ?? "oz";

  const baseEvent = useCallback(
    () => ({ baby_id: baby!.id, logged_by: userId, device, end_at: null, breast_side_minutes: null }),
    [baby, userId, device],
  );

  // ---- actions -----------------------------------------------------------
  const logFeed = useCallback(
    (f: FeedInput) => {
      if (!baby) return;
      const now = new Date();
      const ops: Op[] = [];
      const undoOps: Op[] = [];
      let working = batchesRef.current;
      let thawed: MilkBatch | null = null;

      if (f.thawBatchId) {
        const b = working.find((x) => x.id === f.thawBatchId);
        if (b) {
          thawed = thawFn(b, now, settings ?? undefined);
          working = working.map((x) => (x.id === b.id ? thawed! : x));
          // No undo for the thaw itself: thawed milk can't go back in the freezer.
          ops.push({
            kind: "update",
            table: "milk_batches",
            id: b.id,
            patch: { location: "thawed", thawed_at: thawed.thawed_at, expires_at: thawed.expires_at },
          });
        }
      }

      const eventId = crypto.randomUUID();
      const event = {
        ...baseEvent(),
        id: eventId,
        type: "feed",
        start_at: f.startAt.toISOString(),
        amount_ml: round2(f.amountMl),
        feed_source: f.source,
        details: f.source === "mixed" ? { breast_milk_ml: round2(f.breastMilkMl) } : {},
      };
      ops.push({ kind: "upsert", table: "events", row: event });

      let allocations: Allocation[] = [];
      if (f.breastMilkMl > 0) {
        allocations = planDeduction(working, f.breastMilkMl, now).allocations;
        for (const a of allocations) {
          const id = crypto.randomUUID();
          ops.push({
            kind: "upsert",
            table: "milk_consumption",
            row: { id, baby_id: baby.id, feed_event_id: eventId, batch_id: a.batchId, amount_ml: a.amountMl },
          });
          undoOps.push({ kind: "delete", table: "milk_consumption", id });
        }
      }
      undoOps.push({ kind: "delete", table: "events", id: eventId });

      commit(ops);
      showToast(`Feed logged · ${formatVolume(f.amountMl, units)} at ${f.startAt.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`, () => commit(undoOps));
    },
    [baby, settings, baseEvent, commit, showToast, units],
  );

  /** Edit a feed. Its stash deductions are released and re-planned for the new amount/type. */
  const updateFeed = useCallback(
    (id: string, f: Omit<FeedInput, "thawBatchId">) => {
      if (!baby) return;
      const old = consumptionsRef.current.filter((c) => c.feed_event_id === id);
      const restored = applyAllocations(
        batchesRef.current,
        old.map((c) => ({ batchId: c.batch_id, amountMl: c.amount_ml })),
        -1,
      );
      const ops: Op[] = old.map((c) => ({ kind: "delete" as const, table: "milk_consumption" as const, id: c.id }));
      ops.push({
        kind: "update",
        table: "events",
        id,
        patch: {
          start_at: f.startAt.toISOString(),
          amount_ml: round2(f.amountMl),
          feed_source: f.source,
          details: f.source === "mixed" ? { breast_milk_ml: round2(f.breastMilkMl) } : {},
        },
      });
      // Feeds with no stash link (imported, or logged before the stash existed)
      // only take the increase in breast milk from the stash, never the whole amount.
      const prev = eventsRef.current.find((e) => e.id === id);
      const prevBm = prev?.feed_source === "breast" ? Infinity : prev?.feed_source === "breast_milk" ? Number(prev.amount_ml ?? 0) : prev?.feed_source === "mixed" ? Number(prev.details?.breast_milk_ml ?? 0) : 0;
      const deduct = old.length ? f.breastMilkMl : Math.max(0, f.breastMilkMl - prevBm);
      if (deduct > 0.5) {
        for (const a of planDeduction(restored, deduct, new Date()).allocations) {
          ops.push({
            kind: "upsert",
            table: "milk_consumption",
            row: { id: crypto.randomUUID(), baby_id: baby.id, feed_event_id: id, batch_id: a.batchId, amount_ml: a.amountMl },
          });
        }
      }
      commit(ops);
      showToast("Feed updated");
    },
    [baby, commit, showToast],
  );

  const updateDiaper = useCallback(
    (id: string, d: { wet: boolean; dirty: boolean; color?: string | null; consistency?: string | null; startAt: Date }) => {
      const prev = eventsRef.current.find((e) => e.id === id);
      const details: Record<string, unknown> = { ...(prev?.details ?? {}), wet: d.wet, dirty: d.dirty };
      if (d.dirty && d.color) details.color = d.color;
      else delete details.color;
      if (d.dirty && d.consistency) details.consistency = d.consistency;
      else delete details.consistency;
      commit([{ kind: "update", table: "events", id, patch: { start_at: d.startAt.toISOString(), details } }]);
      showToast("Diaper updated");
    },
    [commit, showToast],
  );

  const updatePump = useCallback(
    (id: string, p: { amountMl: number; startAt: Date }) => {
      const ops: Op[] = [{ kind: "update", table: "events", id, patch: { start_at: p.startAt.toISOString(), amount_ml: round2(p.amountMl) } }];
      const b = batchesRef.current.find((x) => x.pump_event_id === id);
      if (b) {
        const used = b.volume_ml - b.remaining_ml;
        const pumped_at = p.startAt.toISOString();
        const patch: Record<string, unknown> = {
          volume_ml: round2(Math.max(p.amountMl, used, 0.01)),
          remaining_ml: round2(Math.max(0, p.amountMl - used)),
          pumped_at,
        };
        if (b.location !== "thawed") patch.expires_at = computeExpiresAt({ location: b.location, pumped_at, thawed_at: b.thawed_at }, settings ?? undefined);
        ops.push({ kind: "update", table: "milk_batches", id: b.id, patch });
      }
      commit(ops);
      showToast("Pump updated");
    },
    [commit, showToast, settings],
  );

  const deleteEvent = useCallback(
    (id: string) => {
      const e = eventsRef.current.find((x) => x.id === id);
      if (!e) return;
      const ops: Op[] = [];
      const undo: Op[] = [];
      const cons = consumptionsRef.current.filter((c) => c.feed_event_id === id);
      for (const c of cons) ops.push({ kind: "delete", table: "milk_consumption", id: c.id });
      const batch = e.type === "pump" ? batchesRef.current.find((b) => b.pump_event_id === id) : undefined;
      // Only remove a pump's batch if none of it has been drunk yet.
      const dropBatch = batch && batch.remaining_ml >= batch.volume_ml - 0.01;
      if (dropBatch) ops.push({ kind: "delete", table: "milk_batches", id: batch!.id });
      ops.push({ kind: "delete", table: "events", id });

      undo.push({ kind: "upsert", table: "events", row: { ...e } as unknown as Record<string, unknown> });
      if (dropBatch) undo.push({ kind: "upsert", table: "milk_batches", row: { ...batch! } as unknown as Record<string, unknown> });
      for (const c of cons) undo.push({ kind: "upsert", table: "milk_consumption", row: { ...c } as unknown as Record<string, unknown> });

      commit(ops);
      const label = e.type === "feed" ? "Feed" : e.type === "pump" ? "Pump" : e.type === "diaper" ? "Diaper" : "Entry";
      showToast(`${label} deleted`, () => commit(undo));
    },
    [commit, showToast],
  );

  const logPump = useCallback(
    (p: { amountMl: number; location: "fridge" | "freezer"; pumpedAt: Date }) => {
      if (!baby || p.amountMl <= 0) return;
      const eventId = crypto.randomUUID();
      const batchId = crypto.randomUUID();
      const pumped_at = p.pumpedAt.toISOString();
      const batch = {
        id: batchId,
        baby_id: baby.id,
        pump_event_id: eventId,
        volume_ml: round2(p.amountMl),
        remaining_ml: round2(p.amountMl),
        pumped_at,
        location: p.location,
        frozen_at: p.location === "freezer" ? pumped_at : null,
        thawed_at: null,
        status: "available",
        expires_at: computeExpiresAt({ location: p.location, pumped_at, thawed_at: null }, settings ?? undefined),
      };
      commit([
        { kind: "upsert", table: "events", row: { ...baseEvent(), id: eventId, type: "pump", start_at: pumped_at, amount_ml: batch.volume_ml, feed_source: null, details: { location: p.location } } },
        { kind: "upsert", table: "milk_batches", row: batch },
      ]);
      showToast(`Pumped ${formatVolume(p.amountMl, units)} → ${p.location}`, () =>
        commit([
          { kind: "delete", table: "milk_batches", id: batchId },
          { kind: "delete", table: "events", id: eventId },
        ]),
      );
    },
    [baby, settings, baseEvent, commit, showToast, units],
  );

  const logDiaper = useCallback(
    (d: { wet: boolean; dirty: boolean; color?: string; consistency?: string; at?: Date }) => {
      if (!baby) return;
      const id = crypto.randomUUID();
      const details: Record<string, unknown> = { wet: d.wet, dirty: d.dirty };
      if (d.color) details.color = d.color;
      if (d.consistency) details.consistency = d.consistency;
      commit([
        { kind: "upsert", table: "events", row: { ...baseEvent(), id, type: "diaper", start_at: (d.at ?? new Date()).toISOString(), amount_ml: null, feed_source: null, details } },
      ]);
      const label = d.wet && d.dirty ? "Wet + dirty" : d.dirty ? "Dirty" : "Wet";
      showToast(`${label} diaper`, () => commit([{ kind: "delete", table: "events", id }]));
    },
    [baby, baseEvent, commit, showToast],
  );

  const patchBatch = useCallback(
    (b: MilkBatch, next: MilkBatch, label: string, undoable: boolean) => {
      const patch = {
        location: next.location,
        frozen_at: next.frozen_at,
        thawed_at: next.thawed_at,
        expires_at: next.expires_at,
        status: next.status,
      };
      const prev = {
        location: b.location,
        frozen_at: b.frozen_at,
        thawed_at: b.thawed_at,
        expires_at: b.expires_at,
        status: b.status,
      };
      commit([{ kind: "update", table: "milk_batches", id: b.id, patch }]);
      showToast(label, undoable ? () => commit([{ kind: "update", table: "milk_batches", id: b.id, patch: prev }]) : undefined);
    },
    [commit, showToast],
  );

  const moveToFreezer = useCallback(
    (id: string) => {
      const b = batchesRef.current.find((x) => x.id === id);
      if (!b) return;
      patchBatch(b, moveToFreezerFn(b, new Date(), settings ?? undefined), `Moved ${formatVolume(b.remaining_ml, units)} to freezer`, true);
    },
    [patchBatch, settings, units],
  );

  const thawBatch = useCallback(
    (id: string) => {
      const b = batchesRef.current.find((x) => x.id === id);
      if (!b) return;
      // Undo is offered for a mis-tap within 10s (the milk hasn't actually warmed yet).
      patchBatch(b, thawFn(b, new Date(), settings ?? undefined), `Thawing ${formatVolume(b.remaining_ml, units)}. Use within ${settings?.thawed_hours ?? 24}h`, true);
    },
    [patchBatch, settings, units],
  );

  const discardBatch = useCallback(
    (id: string) => {
      const b = batchesRef.current.find((x) => x.id === id);
      if (!b) return;
      patchBatch(b, discardBatchFn(b), `Discarded ${formatVolume(b.remaining_ml, units)}`, true);
    },
    [patchBatch, units],
  );

  const addStartingStash = useCallback(
    (rows: { amountMl: number; location: "fridge" | "freezer"; pumpedAt: Date }[]) => {
      if (!baby) return;
      const now = Date.now();
      const ops = rows
        .filter((r) => r.amountMl > 0)
        .map((r) => {
          const pumped_at = r.pumpedAt.toISOString();
          const expires_at = computeExpiresAt({ location: r.location, pumped_at, thawed_at: null }, settings ?? undefined);
          return {
            kind: "upsert" as const,
            table: "milk_batches" as const,
            row: {
              id: crypto.randomUUID(),
              baby_id: baby.id,
              pump_event_id: null,
              volume_ml: round2(r.amountMl),
              remaining_ml: round2(r.amountMl),
              pumped_at,
              location: r.location,
              frozen_at: r.location === "freezer" ? pumped_at : null,
              thawed_at: null,
              expires_at,
              status: Date.parse(expires_at) <= now ? "expired" : "available",
            },
          };
        });
      commit(ops);
      showToast(`Added ${ops.length} batch${ops.length === 1 ? "" : "es"} to the stash`, () =>
        commit(ops.map((o) => ({ kind: "delete" as const, table: "milk_batches" as const, id: (o.row as { id: string }).id }))),
      );
    },
    [baby, settings, commit, showToast],
  );

  const updateSettings = useCallback(
    (patch: Partial<Settings>) => {
      if (!baby) return;
      commit([{ kind: "update", table: "settings", id: baby.id, idColumn: "baby_id", patch: patch as Record<string, unknown> }]);
    },
    [baby, commit],
  );

  const addWeight = useCallback(
    (weightOz: number, date: string) => {
      if (!baby) return;
      commit([{ kind: "upsert", table: "weights", row: { id: crypto.randomUUID(), baby_id: baby.id, date, weight_oz: round2(weightOz) } }]);
    },
    [baby, commit],
  );

  const invite = useCallback(
    async (email: string) => {
      if (!baby || demo.current) return;
      const { error: e } = await supabase()
        .from("household_invites")
        .upsert({ household_id: baby.household_id, email: email.trim().toLowerCase(), invited_by: userId }, { onConflict: "household_id,email" });
      if (e) throw e;
    },
    [baby, userId],
  );

  const createHousehold = useCallback(
    async (babyName: string, birthDate: string) => {
      const { error: e } = await supabase().rpc("create_household", { p_name: `${babyName}'s home`, p_baby_name: babyName, p_birth_date: birthDate });
      if (e) throw e;
      setStatus("loading");
      await load();
    },
    [load],
  );

  const signOut = useCallback(async () => {
    if (demo.current) {
      localStorage.removeItem(DEMO_KEY);
      window.location.href = "/";
      return;
    }
    await supabase().auth.signOut();
  }, []);

  const value = useMemo<Store>(
    () => ({
      status,
      error,
      session,
      baby,
      settings,
      events,
      batches,
      weights,
      sync,
      pending,
      toast,
      device,
      dismissToast: () => setToast(null),
      refresh: async () => {
        await flush();
        await load();
      },
      signOut,
      createHousehold,
      logFeed,
      logPump,
      logDiaper,
      moveToFreezer,
      thawBatch,
      discardBatch,
      addStartingStash,
      updateSettings,
      addWeight,
      invite,
      consumptions,
      updateFeed,
      updateDiaper,
      updatePump,
      deleteEvent,
    }),
    [status, error, session, baby, settings, events, batches, weights, sync, pending, toast, device, load, signOut, createHousehold, logFeed, logPump, logDiaper, moveToFreezer, thawBatch, discardBatch, addStartingStash, updateSettings, addWeight, invite, consumptions, updateFeed, updateDiaper, updatePump, deleteEvent],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

const round2 = (x: number) => Math.round(x * 100) / 100;
