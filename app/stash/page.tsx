"use client";
import Link from "next/link";
import { useState } from "react";
import { Gate } from "@/components/Gate";
import { Group, Page } from "@/components/Page";
import { SheetsProvider, useSheets } from "@/components/Sheets";
import { cx } from "@/components/ui";
import { useDashboard } from "@/lib/derive";
import { useNow } from "@/lib/hooks";
import { useCora } from "@/lib/store";
import { isExpired, isPastBest } from "@/lib/stash";
import { formatDate, formatRelativeDay } from "@/lib/time";
import type { MilkBatch } from "@/lib/types";
import { formatVolume, type Units } from "@/lib/units";

export default function StashPage() {
  return (
    <Gate>
      <SheetsProvider>
        <StashScreen />
      </SheetsProvider>
    </Gate>
  );
}

function StashScreen() {
  const { batches, settings, moveToFreezer } = useCora();
  const { open } = useSheets();
  const now = useNow(60_000);
  const d = useDashboard(now);
  if (!d || !settings) return null;
  const u = settings.units;
  const risk = new Map(d.risk.batches.map((r) => [r.batchId, r.atRiskMl]));

  const live = batches.filter((b) => b.status === "available" || b.status === "expired");
  const expired = live.filter((b) => b.remaining_ml > 0 && isExpired(b, now)).sort(byExpiry);
  const usable = live.filter((b) => b.remaining_ml > 0 && !isExpired(b, now));
  const thawed = usable.filter((b) => b.location === "thawed").sort(byExpiry);
  const fridge = usable.filter((b) => b.location === "fridge").sort(byExpiry);
  const freezer = usable.filter((b) => b.location === "freezer").sort((a, b) => a.pumped_at.localeCompare(b.pumped_at));
  const freezable = d.risk.batches.filter((b) => b.canFreeze);
  const s = d.supply;

  return (
    <Page title="Milk stash">
      <section className="card p-6">
        <div className={cx("tabular text-5xl font-semibold tracking-tight", { green: "text-green", amber: "text-amber", red: "text-red" }[s.color])}>
          {s.totalDays == null ? formatVolume(s.usableMl, u) : `${s.totalDays.toFixed(1)} days`}
        </div>
        <div className="mt-1 text-muted">
          {formatVolume(s.usableMl, u)} usable · she drinks ~{formatVolume(d.rate.mlPerDay, u)}/day
          {d.rate.source === "fallback" ? " (from your daily target; not enough recent history)" : " (last 3 days)"}
        </div>
        <div className="mt-4 grid grid-cols-3 gap-3 text-center">
          <Stat label="Fridge" ml={fridge.reduce((a, b) => a + b.remaining_ml, 0)} u={u} />
          <Stat label="Thawed" ml={thawed.reduce((a, b) => a + b.remaining_ml, 0)} u={u} />
          <Stat label="Freezer" ml={s.frozenMl} u={u} />
        </div>
        {d.risk.atRiskMl >= 14 && freezable.length > 0 && (
          <div className="mt-4 flex items-center justify-between gap-3 rounded-2xl bg-accent-soft px-4 py-3">
            <span>~{formatVolume(d.risk.atRiskMl, u)} will expire before she can drink it.</span>
            <button
              type="button"
              className="pressable shrink-0 rounded-xl bg-accent px-3 py-2 text-sm font-semibold text-accent-ink"
              onClick={() => freezable.forEach((b) => moveToFreezer(b.batchId))}
            >
              Freeze it
            </button>
          </div>
        )}
        <div className="mt-4 flex gap-2">
          <button type="button" onClick={() => open("pump")} className="pressable h-12 flex-1 rounded-2xl bg-accent font-semibold text-accent-ink">
            + Pump
          </button>
          <Link href="/stash/start" className="pressable flex h-12 flex-1 items-center justify-center rounded-2xl bg-card-2 font-semibold">
            Starting stash
          </Link>
        </div>
      </section>

      {expired.length > 0 && (
        <Group title="Expired" footer="Expired milk never counts toward supply.">
          {expired.map((b) => (
            <BatchRow key={b.id} b={b} u={u} now={now} />
          ))}
        </Group>
      )}
      {thawed.length > 0 && (
        <Group title="Thawed · use first" footer="Thawed milk can't be refrozen.">
          {thawed.map((b) => (
            <BatchRow key={b.id} b={b} u={u} now={now} atRisk={risk.get(b.id)} />
          ))}
        </Group>
      )}
      <Group title="Fridge">
        {fridge.length ? fridge.map((b) => <BatchRow key={b.id} b={b} u={u} now={now} atRisk={risk.get(b.id)} />) : <Empty />}
      </Group>
      <Group title="Freezer" footer="Oldest first. Thaw moves a whole batch to the fridge with a 24-hour clock.">
        {freezer.length ? freezer.map((b) => <BatchRow key={b.id} b={b} u={u} now={now} pastBest={isPastBest(b, now, settings)} />) : <Empty />}
      </Group>
    </Page>
  );
}

const byExpiry = (a: MilkBatch, b: MilkBatch) => a.expires_at.localeCompare(b.expires_at);

function Stat({ label, ml, u }: { label: string; ml: number; u: Units }) {
  return (
    <div className="rounded-2xl bg-card-2 py-3">
      <div className="tabular text-xl font-semibold">{formatVolume(ml, u)}</div>
      <div className="text-[13px] text-muted">{label}</div>
    </div>
  );
}

function Empty() {
  return <div className="px-4 py-4 text-[15px] text-muted">Nothing here</div>;
}

function BatchRow({ b, u, now, atRisk, pastBest }: { b: MilkBatch; u: Units; now: Date; atRisk?: number; pastBest?: boolean }) {
  const { moveToFreezer, thawBatch, discardBatch } = useCora();
  const [confirm, setConfirm] = useState(false);
  const expired = isExpired(b, now);
  const soon = !expired && Date.parse(b.expires_at) - now.getTime() < 86_400_000;
  return (
    <div className="flex items-center justify-between gap-3 px-4 py-3">
      <div className="min-w-0">
        <div className="tabular text-[17px] font-semibold">
          {formatVolume(b.remaining_ml, u)}
          {b.remaining_ml < b.volume_ml && <span className="ml-1 text-[13px] font-normal text-muted">of {formatVolume(b.volume_ml, u)}</span>}
        </div>
        <div className="text-[13px] text-muted">
          Pumped {formatDate(b.pumped_at)} ·{" "}
          <span className={cx(expired && "font-semibold text-red", soon && "font-semibold text-amber")}>
            {expired ? "expired" : "expires"} {formatRelativeDay(b.expires_at, now)}
          </span>
          {pastBest && <span className="text-amber"> · past best (use soon)</span>}
          {atRisk && atRisk > 1 ? <span className="text-amber"> · ~{formatVolume(atRisk, u)} won&apos;t get used in time</span> : null}
        </div>
      </div>
      <div className="flex shrink-0 gap-2">
        {!expired && b.location === "fridge" && (
          <ActionBtn onClick={() => moveToFreezer(b.id)}>Freeze</ActionBtn>
        )}
        {!expired && b.location === "freezer" && <ActionBtn onClick={() => thawBatch(b.id)}>Thaw</ActionBtn>}
        {confirm || expired ? (
          <ActionBtn danger onClick={() => discardBatch(b.id)}>
            {expired ? "Discard" : "Tap to confirm"}
          </ActionBtn>
        ) : (
          <ActionBtn onClick={() => setConfirm(true)} muted>
            Discard
          </ActionBtn>
        )}
      </div>
    </div>
  );
}

function ActionBtn({ children, onClick, danger, muted }: { children: React.ReactNode; onClick: () => void; danger?: boolean; muted?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cx(
        "pressable rounded-xl px-3 py-2 text-sm font-semibold",
        danger ? "bg-red-soft text-red" : muted ? "bg-card-2 text-muted" : "bg-accent-soft text-accent-strong",
      )}
    >
      {children}
    </button>
  );
}
