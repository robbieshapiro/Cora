"use client";
import Link from "next/link";
import { useState } from "react";
import { Gate } from "@/components/Gate";
import { Group, MiniStepper, Page, Row } from "@/components/Page";
import { Button, Segmented } from "@/components/ui";
import { useCora } from "@/lib/store";
import { feedsPerDay, formatDuration, perFeedCeilingMl } from "@/lib/schedule";
import { formatVolume, OZ_STEP_ML } from "@/lib/units";
import { formatDate, toLocalDateInput } from "@/lib/time";

export default function SettingsPage() {
  return (
    <Gate>
      <SettingsScreen />
    </Gate>
  );
}

function SettingsScreen() {
  const { settings, weights, updateSettings, addWeight, invite, signOut, session, device, baby } = useCora();
  const [lb, setLb] = useState("");
  const [oz, setOz] = useState("");
  const [wDate, setWDate] = useState(toLocalDateInput(new Date()));
  const [email, setEmail] = useState("");
  const [inviteMsg, setInviteMsg] = useState<string | null>(null);
  const [deviceName, setDeviceName] = useState(device);
  if (!settings || !baby) return null;
  const u = settings.units;
  const step = u === "oz" ? OZ_STEP_ML : 5;
  const latest = weights[weights.length - 1];
  const ceiling = perFeedCeilingMl(latest?.weight_oz ?? null, settings);
  const set = (patch: Partial<typeof settings>) => updateSettings(patch);
  const r2 = (x: number) => Math.round(x * 100) / 100;

  return (
    <Page title="Settings">
      <Group title="Feeding" footer="Interval is start to start. The next feed is never scheduled past the max interval.">
        <Row label="Target interval">
          <MiniStepper
            value={formatDuration(settings.interval_min)}
            onMinus={() => set({ interval_min: Math.max(60, settings.interval_min - 15) })}
            onPlus={() => set({ interval_min: Math.min(settings.max_interval_min, settings.interval_min + 15) })}
          />
        </Row>
        <Row label="Max interval">
          <MiniStepper
            value={formatDuration(settings.max_interval_min)}
            onMinus={() => set({ max_interval_min: Math.max(settings.interval_min, settings.max_interval_min - 15) })}
            onPlus={() => set({ max_interval_min: Math.min(720, settings.max_interval_min + 15) })}
          />
        </Row>
        <Row label="Target per feed" sub={ceiling ? `Weight-based ceiling ≈ ${formatVolume(ceiling, u)}` : "Add a weight to see the ceiling"}>
          <MiniStepper
            value={formatVolume(settings.target_amount_ml, u)}
            onMinus={() => set({ target_amount_ml: r2(Math.max(step, settings.target_amount_ml - step)) })}
            onPlus={() => set({ target_amount_ml: r2(settings.target_amount_ml + step) })}
          />
        </Row>
        <Row
          label="Daily target"
          sub={settings.daily_target_ml ? "Optional" : `Off · using ${formatVolume(settings.target_amount_ml * feedsPerDay(settings), u)} (target × ${feedsPerDay(settings).toFixed(0)} feeds)`}
        >
          {settings.daily_target_ml ? (
            <>
              <MiniStepper
                value={formatVolume(settings.daily_target_ml, u)}
                onMinus={() => set({ daily_target_ml: r2(Math.max(step, settings.daily_target_ml! - step * 2)) })}
                onPlus={() => set({ daily_target_ml: r2(settings.daily_target_ml! + step * 2) })}
              />
              <button type="button" className="text-sm text-muted" onClick={() => set({ daily_target_ml: null })}>
                Off
              </button>
            </>
          ) : (
            <button
              type="button"
              className="pressable rounded-xl bg-accent-soft px-3 py-1.5 text-sm font-semibold text-accent-strong"
              onClick={() => set({ daily_target_ml: r2(settings.target_amount_ml * feedsPerDay(settings)) })}
            >
              Set
            </button>
          )}
        </Row>
        <Row label="Units">
          <Segmented
            className="w-36"
            value={u}
            onChange={(v) => set({ units: v })}
            options={[
              { value: "oz", label: "oz" },
              { value: "ml", label: "ml" },
            ]}
          />
        </Row>
      </Group>

      <Group title="Weight" footer={latest ? `Latest: ${Math.floor(latest.weight_oz / 16)} lb ${(latest.weight_oz % 16).toFixed(1)} oz on ${formatDate(latest.date + "T12:00")}` : undefined}>
        <div className="flex flex-wrap items-center gap-2 px-4 py-3">
          <input inputMode="numeric" placeholder="lb" value={lb} onChange={(e) => setLb(e.target.value)} className="h-11 w-16 rounded-xl bg-card-2 px-3 text-center text-[17px] outline-none" />
          <span className="text-muted">lb</span>
          <input inputMode="decimal" placeholder="oz" value={oz} onChange={(e) => setOz(e.target.value)} className="h-11 w-16 rounded-xl bg-card-2 px-3 text-center text-[17px] outline-none" />
          <span className="text-muted">oz</span>
          <input type="date" value={wDate} onChange={(e) => setWDate(e.target.value)} className="h-11 rounded-xl bg-card-2 px-3 text-[15px] outline-none" />
          <Button
            className="h-11 px-4"
            disabled={!lb && !oz}
            onClick={() => {
              const total = Number(lb || 0) * 16 + Number(oz || 0);
              if (total > 0) addWeight(total, wDate);
              setLb("");
              setOz("");
            }}
          >
            Add
          </Button>
        </div>
      </Group>

      <Group title="Night mode" footer="The kitchen iPad dims to the next feed only during these hours. Phones switch to dark.">
        <Row label="Starts">
          <input type="time" value={settings.night_start.slice(0, 5)} onChange={(e) => set({ night_start: e.target.value })} className="rounded-xl bg-card-2 px-3 py-2 text-[17px] outline-none" />
        </Row>
        <Row label="Ends">
          <input type="time" value={settings.night_end.slice(0, 5)} onChange={(e) => set({ night_end: e.target.value })} className="rounded-xl bg-card-2 px-3 py-2 text-[17px] outline-none" />
        </Row>
      </Group>

      <Group title="Milk expiration" footer="Defaults follow CDC guidance for healthy, full-term babies. Changes apply to milk logged from now on.">
        <Row label="Fresh in fridge">
          <MiniStepper value={`${settings.fridge_days} days`} onMinus={() => set({ fridge_days: Math.max(1, settings.fridge_days - 1) })} onPlus={() => set({ fridge_days: Math.min(8, settings.fridge_days + 1) })} />
        </Row>
        <Row label="Freezer, best within">
          <MiniStepper value={`${Math.round(settings.freezer_best_days / 30.5)} mo`} onMinus={() => set({ freezer_best_days: Math.max(30, settings.freezer_best_days - 30) })} onPlus={() => set({ freezer_best_days: Math.min(settings.freezer_max_days, settings.freezer_best_days + 30) })} />
        </Row>
        <Row label="Freezer, hard limit">
          <MiniStepper value={`${Math.round(settings.freezer_max_days / 30.5)} mo`} onMinus={() => set({ freezer_max_days: Math.max(settings.freezer_best_days, settings.freezer_max_days - 30) })} onPlus={() => set({ freezer_max_days: Math.min(730, settings.freezer_max_days + 30) })} />
        </Row>
        <Row label="Thawed in fridge">
          <MiniStepper value={`${settings.thawed_hours} h`} onMinus={() => set({ thawed_hours: Math.max(1, settings.thawed_hours - 1) })} onPlus={() => set({ thawed_hours: Math.min(48, settings.thawed_hours + 1) })} />
        </Row>
      </Group>

      <Group title="Milk stash">
        <Link href="/stash" className="block">
          <Row label="Stash detail">›</Row>
        </Link>
        <Link href="/stash/start" className="block">
          <Row label="Starting stash" sub="One-time entry of what's already in the fridge and freezer">›</Row>
        </Link>
      </Group>

      <Group title="Household" footer="They'll get access the next time they sign in with that email.">
        <div className="flex gap-2 px-4 py-3">
          <input type="email" placeholder="Invite by email" value={email} onChange={(e) => setEmail(e.target.value)} className="h-11 flex-1 rounded-xl bg-card-2 px-3 text-[17px] outline-none" />
          <Button
            className="h-11 px-4"
            disabled={!email.includes("@")}
            onClick={async () => {
              try {
                await invite(email);
                setInviteMsg(`Invited ${email}`);
                setEmail("");
              } catch (e) {
                setInviteMsg((e as Error).message);
              }
            }}
          >
            Invite
          </Button>
        </div>
        {inviteMsg && <div className="px-4 pb-3 text-sm text-muted">{inviteMsg}</div>}
        <Row label="This device" sub="Shown on entries logged here">
          <input
            value={deviceName}
            onChange={(e) => setDeviceName(e.target.value)}
            onBlur={() => localStorage.setItem("cora.device", deviceName.trim() || "web")}
            className="h-10 w-36 rounded-xl bg-card-2 px-3 text-right text-[15px] outline-none"
          />
        </Row>
        <Row label="Signed in" sub={session?.user.email}>
          <button type="button" className="text-[15px] font-medium text-red" onClick={() => void signOut()}>
            Sign out
          </button>
        </Row>
      </Group>

      <p className="px-4 text-center text-[13px] text-muted">
        Follow your pediatrician&apos;s guidance. This app only does math on the numbers you enter.
      </p>
    </Page>
  );
}
