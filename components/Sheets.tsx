"use client";
import { createContext, useContext, useState, type ReactNode } from "react";
import { FedSheet } from "./FedSheet";
import { PumpSheet } from "./PumpSheet";
import { DiaperSheet } from "./DiaperSheet";

type SheetName = "fed" | "pump" | "diaper" | null;
const Ctx = createContext<{ open: (s: Exclude<SheetName, null>) => void }>({ open: () => {} });

export const useSheets = () => useContext(Ctx);

export function SheetsProvider({ children }: { children: ReactNode }) {
  const [sheet, setSheet] = useState<SheetName>(null);
  const close = () => setSheet(null);
  return (
    <Ctx.Provider value={{ open: setSheet }}>
      {children}
      <FedSheet open={sheet === "fed"} onClose={close} />
      <PumpSheet open={sheet === "pump"} onClose={close} />
      <DiaperSheet open={sheet === "diaper"} onClose={close} />
    </Ctx.Provider>
  );
}
