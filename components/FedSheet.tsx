"use client";
import { useEffect, useMemo, useState } from "react";
import { useCora } from "@/lib/store";
import { planDeduction, thawCandidates } from "@/lib/stash";
import type { CoraEvent } from "@/lib/types";
import { formatVolume, OZ_STEP_ML, roundToQuarterOzMl } from "@/lib/units";
import { formatDate, formatTime } from "@/lib/time";
import { DateTimeField, TimePicker } from "./TimePicker";
import { LAST_KIND_KEY, useQuickFeed, type FeedKind } from "./useQuickFeed";
import { Button, Segmented, Sheet, Stepper, cx } from "./ui";

const KIND_OPTIONS: { value: FeedKind; label: string }[] = [
  { value: "breast_milk", label: "Breast milk" },
  { value: "formula", label: "Formula" },
  { value: "mixed", label: "Both" },
];

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <h3 className="text-[13px] font-semibold uppercase tracking-wider text-muted">{title}</h3>
      {children}
    </section>
  );
}

/** Log a new feed (edit = undefined) or edit an existing one from History. */
export function FedSheet({ open, onClose, edit }: { open: boolean; onClose: () => void; edit?: CoraEvent | null }) {
  const { settings, batches, logFeed, updateFeed, deleteEvent } = useCora();
  const quick = useQuickFeed();
  const units = settings?.units ?? "oz";
  const step = units === "oz" ? OZ_STEP_ML : 5;
  const [amount, setAmount] = useState(0);
  const [bm, setBm] = useState(0);
  const [kind, setKind] = useState<FeedKind>("breast_milk");
  const [startAt, setStartAt] = useState(() => new Date());
  const [thawStep, setThawStep] = useState<{ shortfall: number } | null>(null);
  const [thawPick, setThawPick] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!open || !settings) return;
    if (edit) {
      setAmount(edit.amount_ml ?? settings.target_amount_ml);
      const k = (edit.feed_source === "formula" || edit.feed_source === "mixed" ? edit.feed_source : "breast_milk") as FeedKind;
      setKind(k);
      setBm(Number(edit.details?.breast_milk_ml ?? (edit.amount_ml ?? 0) / 2));
      setStartAt(new Date(edit.start_at));
    } else {
      setAmount(quick.amountMl);
      setKind(quick.kind);
      setBm(quick.kind === "mixed" ? quick.breastMl : roundToQuarterOzMl(quick.amountMl / 2));
      setStartAt(new Date());
    }
    setThawStep(null);
    setThawPick(null);
    setConfirmDelete(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, edit?.id]);

  const breastMl = kind === "breast_milk" ? amount : kind === "mixed" ? Math.min(bm, amount) : 0;
  const candidates = useMemo(() => thawCandidates(batches, new Date()), [batches]);
  const adj = (v: number, d: number) => Math.max(0, Math.round((v + d) * 100) / 100);

  const save = (thawBatchId?: string | null) => {
    if (edit) {
      updateFeed(edit.id, { amountMl: amount, source: kind, breastMilkMl: breastMl, startAt });
    } else {
      localStorage.setItem(LAST_KIND_KEY, kind);
      logFeed({ amountMl: amount, source: kind, breastMilkMl: breastMl, startAt, thawBatchId });
    }
    onClose();
  };

  const onSave = () => {
    if (!edit && breastMl > 0 && !thawStep) {
      const plan = planDeduction(batches, breastMl, new Date());
      if (plan.shortfallMl > 0.5 && batches.some((b) => b.status === "available") && candidates.length) {
        setThawStep({ shortfall: plan.shortfallMl });
        setThawPick(candidates[0].id);
        return;
      }
    }
    save(null);
  };

  if (thawStep) {
    return (
      <Sheet
        open={open}
        onClose={onClose}
        title="Thaw from freezer?"
        footer={
          <div className="space-y-2">
            <Button onClick={() => save(thawPick)} className="h-14 w-full text-lg" disabled={!thawPick}>
              Thaw and save feed
            </Button>
            <Button onClick={() => save(null)} variant="ghost" className="h-12 w-full">
              Save without thawing
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <p className="text-[15px] text-muted">
            The fridge is {formatVolume(thawStep.shortfall, units)} short. Pick a frozen batch to thaw (oldest first). Thawed milk is good
            for {settings?.thawed_hours ?? 24} hours and can&apos;t be refrozen.
          </p>
          <div className="space-y-2">
            {candidates.map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() => setThawPick(b.id)}
                className={cx(
                  "pressable flex w-full items-center justify-between rounded-2xl px-4 py-3 text-left",
                  thawPick === b.id ? "bg-accent-soft ring-2 ring-accent" : "bg-card-2",
                )}
              >
                <span className="font-semibold">{formatVolume(b.remaining_ml, units)}</span>
                <span className="text-sm text-muted">pumped {formatDate(b.pumped_at)}</span>
              </button>
            ))}
          </div>
        </div>
      </Sheet>
    );
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={edit ? "Edit feed" : "Log feed"}
      footer={
        <div className="space-y-2">
          <Button onClick={onSave} className="h-16 w-full text-lg" disabled={amount <= 0}>
            {edit ? "Save changes" : `Save feed · ${formatVolume(amount, units)} at ${formatTime(startAt)}`}
          </Button>
          {edit && (
            <Button
              variant="danger"
              className="h-12 w-full"
              onClick={() => {
                if (!confirmDelete) return setConfirmDelete(true);
                deleteEvent(edit.id);
                onClose();
              }}
            >
              {confirmDelete ? "Tap again to delete" : "Delete feed"}
            </Button>
          )}
        </div>
      }
    >
      <div className="space-y-6">
        <Section title="Amount">
          <Stepper
            big
            display={formatVolume(amount, units)}
            onMinus={() => setAmount((v) => adj(v, -step))}
            onPlus={() => setAmount((v) => adj(v, step))}
          />
          {settings && Math.abs(amount - settings.target_amount_ml) > 0.5 && (
            <button type="button" onClick={() => setAmount(settings.target_amount_ml)} className="pressable mx-auto block rounded-full bg-card-2 px-4 py-1.5 text-sm font-medium">
              Reset to target {formatVolume(settings.target_amount_ml, units)}
            </button>
          )}
        </Section>

        <Section title="Type">
          <Segmented value={kind} options={KIND_OPTIONS} onChange={setKind} />
          {kind === "mixed" && (
            <div className="fade-in rounded-3xl bg-card-2 p-4">
              <Stepper
                label="Of that, breast milk"
                display={formatVolume(Math.min(bm, amount), units)}
                onMinus={() => setBm((v) => adj(Math.min(v, amount), -step))}
                onPlus={() => setBm((v) => Math.min(amount, adj(v, step)))}
              />
              <div className="mt-2 text-center text-sm text-muted">Formula {formatVolume(Math.max(0, amount - Math.min(bm, amount)), units)}</div>
            </div>
          )}
        </Section>

        <Section title="When">
          {edit ? <DateTimeField value={startAt} onChange={setStartAt} label="Started" /> : <TimePicker value={startAt} onChange={setStartAt} />}
        </Section>
      </div>
    </Sheet>
  );
}
