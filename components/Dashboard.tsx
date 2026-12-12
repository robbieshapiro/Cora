"use client";
import { useState } from "react";
import { useDashboard } from "@/lib/derive";
import { useCora } from "@/lib/store";
import { isNight, useBurnInShift, useMediaQuery, useNow, useWakeLock } from "@/lib/hooks";
import { ClockView } from "./ClockView";
import { IpadDashboard } from "./IpadDashboard";
import { PhoneDashboard } from "./PhoneDashboard";
import { SheetsProvider } from "./Sheets";

type View = "clock" | "dashboard";

/** Picks the layout for the screen: wide landscape = counter display, otherwise the phone app. */
export function Dashboard() {
  const { settings } = useCora();
  const now = useNow(15_000);
  const d = useDashboard(now);
  const wide = useMediaQuery("(min-width: 900px) and (orientation: landscape)");
  const night = settings ? isNight(now, settings.night_start, settings.night_end) : false;
  const kiosk = wide === true;

  // Night defaults to the clock, day to the dashboard. A manual choice sticks
  // until night starts or ends, then the automatic default takes over again.
  const [override, setOverride] = useState<{ view: View; night: boolean } | null>(null);
  const auto: View = night ? "clock" : "dashboard";
  const view: View = override && override.night === night ? override.view : auto;
  const choose = (v: View) => setOverride({ view: v, night });

  useWakeLock(kiosk);
  const shift = useBurnInShift(kiosk);

  if (!d || !settings || wide === null) return null;
  const units = settings.units;

  return (
    <SheetsProvider>
      {kiosk ? (
        view === "clock" ? (
          <ClockView d={d} units={units} tone={night ? "night" : "day"} shift={shift} onDashboard={() => choose("dashboard")} />
        ) : (
          <IpadDashboard d={d} units={units} now={now} shift={shift} onClock={() => choose("clock")} />
        )
      ) : (
        <PhoneDashboard d={d} units={units} now={now} />
      )}
    </SheetsProvider>
  );
}
