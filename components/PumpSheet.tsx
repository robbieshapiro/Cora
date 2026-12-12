"use client";
import { useEffect, useState } from "react";
import { useCora } from "@/lib/store";
import type { CoraEvent } from "@/lib/types";
import { mlToOz, ozToMl } from "@/lib/units";
import { formatTime } from "@/lib/time";
import { DateTimeField, TimePicker } from "./TimePicker";
import { Button, Segmented, Sheet } from "./ui";

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", ".", "0", "⌫"];

export function PumpSheet({ open, onClose, edit }: { open: boolean; onClose: () => void; edit?: CoraEvent | null }) {
  const { settings, logPump, updatePump, deleteEvent } = useCora();
  const units = settings?.units ?? "oz";
  const [entry, setEntry] = useState("");
  const [location, setLocation] = useState<"fridge" | "freezer">("fridge");
  const [at, setAt] = useState(() => new Date());
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (edit) {
      const v = edit.amount_ml ?? 0;
      setEntry(units === "oz" ? String(Math.round(mlToOz(v) * 100) / 100) : String(Math.round(v)));
      setAt(new Date(edit.start_at));
    } else {
      setEntry("");
      setLocation("fridge");
      setAt(new Date());
    }
    setConfirmDelete(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, edit?.id]);

  const press = (k: string) => {
    setEntry((e) => {
      if (k === "⌫") return e.slice(0, -1);
      if (k === "." && (e.includes(".") || units === "ml")) return e;
      const next = e === "0" && k !== "." ? k : e + k;
      const [, dec] = next.split(".");
      if (dec && dec.length > 2) return e;
      if (Number(next) > (units === "oz" ? 20 : 600)) return e;
      return next;
    });
  };

  const value = Number(entry || 0);
  const ml = units === "oz" ? ozToMl(value) : value;

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={edit ? "Edit pump" : "Log pump"}
      footer={
        <div className="space-y-2">
          <Button
            className="h-16 w-full text-lg"
            disabled={ml <= 0}
            onClick={() => {
              if (edit) updatePump(edit.id, { amountMl: ml, startAt: at });
              else logPump({ amountMl: ml, location, pumpedAt: at });
              onClose();
            }}
          >
            {edit ? "Save changes" : `Save · ${entry || 0} ${units} to ${location} at ${formatTime(at)}`}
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
              {confirmDelete ? "Tap again to delete" : "Delete pump"}
            </Button>
          )}
        </div>
      }
    >
      <div className="space-y-5">
        <div className="rounded-3xl bg-card-2 py-3 text-center">
          <span className="tabular text-6xl font-semibold tracking-tight" style={{ fontFamily: "var(--font-rounded)" }}>
            {entry || "0"}
          </span>
          <span className="ml-2 text-2xl font-medium text-muted">{units}</span>
        </div>
        <div className="grid grid-cols-3 gap-2">
          {KEYS.map((k) => (
            <button key={k} type="button" onClick={() => press(k)} className="pressable h-14 rounded-2xl bg-card-2 text-2xl font-medium" aria-label={k === "⌫" ? "Delete digit" : k}>
              {k}
            </button>
          ))}
        </div>
        {!edit && (
          <div className="space-y-2">
            <div className="text-[13px] font-semibold uppercase tracking-wider text-muted">Store in</div>
            <Segmented
              value={location}
              onChange={setLocation}
              options={[
                { value: "fridge", label: "Fridge" },
                { value: "freezer", label: "Freezer" },
              ]}
            />
          </div>
        )}
        {edit ? <DateTimeField value={at} onChange={setAt} label="Pumped at" /> : <TimePicker value={at} onChange={setAt} label="Pumped at" />}
      </div>
    </Sheet>
  );
}
