"use client";
import { useDashboard } from "@/lib/derive";
import { useCora } from "@/lib/store";
import { isNight, useBurnInShift, useMediaQuery, useNow, useTapToWake, useWakeLock } from "@/lib/hooks";
import { IpadDashboard } from "./IpadDashboard";
import { NightDashboard } from "./NightDashboard";
import { PhoneDashboard } from "./PhoneDashboard";
import { SheetsProvider } from "./Sheets";

/** Picks the layout for the screen: wide landscape = counter dashboard, otherwise the phone app. */
export function Dashboard() {
  const { settings } = useCora();
  const now = useNow(15_000);
  const d = useDashboard(now);
  const wide = useMediaQuery("(min-width: 900px) and (orientation: landscape)");
  const night = settings ? isNight(now, settings.night_start, settings.night_end) : false;
  const kiosk = wide === true;

  useWakeLock(kiosk);
  const awake = useTapToWake(kiosk && night);
  const shift = useBurnInShift(kiosk);

  if (!d || !settings || wide === null) return null;
  const units = settings.units;

  return (
    <SheetsProvider>
      {kiosk ? (
        night && !awake ? (
          <NightDashboard d={d} units={units} shift={shift} />
        ) : (
          <IpadDashboard d={d} units={units} now={now} shift={shift} />
        )
      ) : (
        <PhoneDashboard d={d} units={units} now={now} />
      )}
    </SheetsProvider>
  );
}
