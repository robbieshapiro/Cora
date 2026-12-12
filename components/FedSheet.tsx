"use client";
import { useEffect, useMemo, useState } from "react";
import { useCora } from "@/lib/store";
import { planDeduction, thawCandidates } from "@/lib/stash";
import { formatVolume, OZ_STEP_ML, roundToQuarterOzMl } from "@/lib/units";
import { formatDate, formatTime } from "@/lib/time";
import { Button, Segmented, Sheet, Stepper, cx } from "./ui";

type Kind = "breast_milk" | "formula" | "mixed";
const KIND_OPTIONS: { value: Kind; label: string }[] = [
  { value: "breast_milk", label: "Breast milk" },
  { value: "formula", label: "Formula" },
  { value: "mixed", label: "Both" },
];

const lastKindKey = "cora.lastFeedKind";

export function FedSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { settings, events, batches, logFeed } = useCora();
  const units = settings?.units ?? "oz";
  const step = units === "oz" ? OZ_STEP_ML : 5;
  const [amount, setAmount] = useState(0);
  const [bm, setBm] = useState(0);
  const [kind, setKind] = useState<Kind>("breast_milk");
  const [offset, setOffset] = useState(0);
  const [thawStep, setThawStep] = useState<{ shortfall: number } | null>(null);
  const [thawPick, setThawPick] = useState<string | null>(null);

  // Reset every time the sheet opens: amount = target, type = last used, time = now.
  useEffect(() => {
    if (!open || !settings) return;
    const target = settings.target_amount_ml;
    setAmount(target);
    const last = [...events].reverse().find((e) => e.type === "feed" && e.feed_source !== "breast");
    const fromHistory = (last?.feed_source as Kind | undefined) ?? null;
    const saved = (localStorage.getItem(lastKindKey) as Kind | null) ?? null;
    const k = fromHistory ?? saved ?? "breast_milk";
    setKind(k);
    setBm(roundToQuarterOzMl(target / 2));
    setOffset(0);
    setThawStep(null);
    setThawPick(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const breastMl = kind === "breast_milk" ? amount : kind === "mixed" ? Math.min(bm, amount) : 0;
  const candidates = useMemo(() => thawCandidates(batches, new Date()), [batches]);

  const startAt = () => new Date(Date.now() - offset * 60_000);

  const save = (thawBatchId?: string | null) => {
    localStorage.setItem(lastKindKey, kind);
    logFeed({ amountMl: amount, source: kind, breastMilkMl: breastMl, startAt: startAt(), thawBatchId });
    onClose();
  };

  const onSave = () => {
    if (breastMl > 0 && !thawStep) {
      const plan = planDeduction(batches, breastMl, new Date());
      const hasStash = batches.some((b) => b.status === "available");
      if (plan.shortfallMl > 0.5 && hasStash && candidates.length) {
        setThawStep({ shortfall: plan.shortfallMl });
        setThawPick(candidates[0].id);
        return;
      }
    }
    save(null);
  };

  const adj = (v: number, d: number) => Math.max(0, Math.round((v + d) * 100) / 100);

  return (
    <Sheet open={open} onClose={onClose} title={thawStep ? "Thaw from freezer?" : "Log feed"}>
      {!thawStep ? (
        <div className="space-y-6 pt-2">
          <Stepper
            big
            display={formatVolume(amount, units)}
            onMinus={() => setAmount((v) => adj(v, -step))}
            onPlus={() => setAmount((v) => adj(v, step))}
          />
          <Segmented value={kind} options={KIND_OPTIONS} onChange={setKind} />
          {kind === "mixed" && (
            <div className="fade-in rounded-3xl bg-card-2 p-4">
              <Stepper
                label="Breast milk"
                display={formatVolume(Math.min(bm, amount), units)}
                onMinus={() => setBm((v) => adj(Math.min(v, amount), -step))}
                onPlus={() => setBm((v) => Math.min(amount, adj(v, step)))}
              />
              <div className="mt-2 text-center text-sm text-muted">
                Formula {formatVolume(Math.max(0, amount - Math.min(bm, amount)), units)}
              </div>
            </div>
          )}
          <div>
            <div className="mb-2 text-[13px] font-medium text-muted">Started</div>
            <div className="flex gap-2">
              {[0, 15, 30].map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setOffset(m)}
                  className={cx(
                    "pressable flex-1 rounded-2xl py-3 text-[15px] font-semibold",
                    offset === m ? "bg-accent text-accent-ink" : "bg-card-2",
                  )}
                >
                  {m === 0 ? "Now" : `−${m}m`}
                </button>
              ))}
            </div>
            <div className="mt-2 text-center text-sm text-muted">{formatTime(startAt())}</div>
          </div>
          <Button onClick={onSave} className="h-16 w-full text-lg" disabled={amount <= 0}>
            Save
          </Button>
        </div>
      ) : (
        <div className="space-y-4 pt-2">
          <p className="text-[15px] text-muted">
            The fridge is {formatVolume(thawStep.shortfall, units)} short. Thaw a frozen batch to cover it, oldest first.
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
          <Button onClick={() => save(thawPick)} className="h-14 w-full text-lg" disabled={!thawPick}>
            Thaw & save
          </Button>
          <Button onClick={() => save(null)} variant="ghost" className="h-12 w-full">
            Save without thawing
          </Button>
          <p className="text-center text-xs text-muted">
            Thawed milk is good for {settings?.thawed_hours ?? 24} hours and can&apos;t be refrozen.
          </p>
        </div>
      )}
    </Sheet>
  );
}
