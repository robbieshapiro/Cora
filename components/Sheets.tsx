"use client";
import { createContext, useContext, useState, type ReactNode } from "react";
import type { CoraEvent } from "@/lib/types";
import { FedSheet } from "./FedSheet";
import { PumpSheet } from "./PumpSheet";
import { DiaperSheet } from "./DiaperSheet";

type SheetName = "fed" | "pump" | "diaper";
interface SheetsApi {
  /** Open a log sheet; pass an event to edit it instead. */
  open: (s: SheetName, edit?: CoraEvent) => void;
}
const Ctx = createContext<SheetsApi>({ open: () => {} });

export const useSheets = () => useContext(Ctx);

export function SheetsProvider({ children }: { children: ReactNode }) {
  const [sheet, setSheet] = useState<SheetName | null>(null);
  const [edit, setEdit] = useState<CoraEvent | null>(null);
  const close = () => setSheet(null);
  return (
    <Ctx.Provider
      value={{
        open: (s, e) => {
          setEdit(e ?? null);
          setSheet(s);
        },
      }}
    >
      {children}
      <FedSheet open={sheet === "fed"} onClose={close} edit={edit} />
      <PumpSheet open={sheet === "pump"} onClose={close} edit={edit} />
      <DiaperSheet open={sheet === "diaper"} onClose={close} edit={edit} />
    </Ctx.Provider>
  );
}
