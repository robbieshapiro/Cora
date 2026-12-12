"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Gate } from "@/components/Gate";
import { Group, Page } from "@/components/Page";
import { Button, Segmented } from "@/components/ui";
import { useCora } from "@/lib/store";
import { computeExpiresAt } from "@/lib/stash";
import { formatRelativeDay, toLocalDateInput } from "@/lib/time";
import { ozToMl } from "@/lib/units";

interface Draft {
  key: string;
  amount: string;
  location: "fridge" | "freezer";
  date: string;
}

const blank = (): Draft => ({ key: crypto.randomUUID(), amount: "", location: "fridge", date: toLocalDateInput(new Date()) });

export default function StartingStashPage() {
  return (
    <Gate>
      <StartingStash />
    </Gate>
  );
}

function StartingStash() {
  const { settings, addStartingStash } = useCora();
  const router = useRouter();
  const [rows, setRows] = useState<Draft[]>(() => [blank()]);
  if (!settings) return null;
  const u = settings.units;
  const toMl = (v: string) => (u === "oz" ? ozToMl(Number(v || 0)) : Number(v || 0));
  // Pumped date only (no time): treat as noon local so expiry lands mid-day.
  const pumpedAt = (date: string) => new Date(`${date}T12:00:00`);
  const update = (key: string, patch: Partial<Draft>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const valid = rows.filter((r) => Number(r.amount) > 0 && r.date);

  return (
    <Page title="Starting stash" back="/stash" backLabel="Stash">
      <p className="px-1 text-[15px] text-muted">
        Enter each bag or bottle already in the fridge or freezer. Huckleberry pump history isn&apos;t turned into stash, so this is the
        source of truth from today.
      </p>
      {rows.map((r, i) => {
        const exp = r.date ? computeExpiresAt({ location: r.location, pumped_at: pumpedAt(r.date).toISOString(), thawed_at: null }, settings) : null;
        const expired = exp ? Date.parse(exp) <= Date.now() : false;
        return (
          <Group key={r.key} title={`Batch ${i + 1}`}>
            <div className="space-y-3 px-4 py-4">
              <div className="flex items-center gap-2">
                <input
                  inputMode="decimal"
                  placeholder="Amount"
                  value={r.amount}
                  onChange={(e) => update(r.key, { amount: e.target.value.replace(/[^\d.]/g, "") })}
                  className="h-12 w-28 rounded-xl bg-card-2 px-3 text-center text-xl outline-none"
                />
                <span className="text-muted">{u}</span>
                <input
                  type="date"
                  value={r.date}
                  max={toLocalDateInput(new Date())}
                  onChange={(e) => update(r.key, { date: e.target.value })}
                  className="ml-auto h-12 rounded-xl bg-card-2 px-3 text-[15px] outline-none"
                />
              </div>
              <Segmented
                value={r.location}
                onChange={(v) => update(r.key, { location: v })}
                options={[
                  { value: "fridge", label: "Fridge" },
                  { value: "freezer", label: "Freezer" },
                ]}
              />
              {exp && (
                <div className={expired ? "text-sm font-semibold text-red" : "text-sm text-muted"}>
                  {expired ? "Already expired. It'll be added as expired so you can discard it." : `Expires ${formatRelativeDay(exp)}`}
                </div>
              )}
              {rows.length > 1 && (
                <button type="button" className="text-sm text-red" onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}>
                  Remove
                </button>
              )}
            </div>
          </Group>
        );
      })}
      <Button variant="soft" className="h-12 w-full" onClick={() => setRows((rs) => [...rs, { ...blank(), location: rs[rs.length - 1]?.location ?? "fridge" }])}>
        + Add another batch
      </Button>
      <Button
        className="h-14 w-full text-lg"
        disabled={!valid.length}
        onClick={() => {
          addStartingStash(valid.map((r) => ({ amountMl: toMl(r.amount), location: r.location, pumpedAt: pumpedAt(r.date) })));
          router.push("/stash");
        }}
      >
        Add {valid.length || ""} to stash
      </Button>
    </Page>
  );
}
