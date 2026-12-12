"use client";
import { useEffect, useState } from "react";
import { useCora } from "@/lib/store";
import { ozToMl } from "@/lib/units";
import { formatTime } from "@/lib/time";
import { Button, Segmented, Sheet, cx } from "./ui";

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", ".", "0", "⌫"];

export function PumpSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { settings, logPump } = useCora();
  const units = settings?.units ?? "oz";
  const [entry, setEntry] = useState("");
  const [location, setLocation] = useState<"fridge" | "freezer">("fridge");
  const [offset, setOffset] = useState(0);

  useEffect(() => {
    if (open) {
      setEntry("");
      setLocation("fridge");
      setOffset(0);
    }
  }, [open]);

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
  const pumpedAt = () => new Date(Date.now() - offset * 60_000);

  return (
    <Sheet open={open} onClose={onClose} title="Log pump">
      <div className="space-y-5 pt-2">
        <div className="text-center">
          <span className="tabular text-6xl font-semibold tracking-tight" style={{ fontFamily: "var(--font-rounded)" }}>
            {entry || "0"}
          </span>
          <span className="ml-2 text-2xl font-medium text-muted">{units}</span>
        </div>
        <div className="grid grid-cols-3 gap-2">
          {KEYS.map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => press(k)}
              className="pressable h-14 rounded-2xl bg-card-2 text-2xl font-medium"
            >
              {k}
            </button>
          ))}
        </div>
        <Segmented
          value={location}
          onChange={setLocation}
          options={[
            { value: "fridge", label: "Fridge" },
            { value: "freezer", label: "Freezer" },
          ]}
        />
        <div className="flex items-center gap-2">
          {[0, 15, 30, 60].map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setOffset(m)}
              className={cx("pressable flex-1 rounded-2xl py-2.5 text-[15px] font-semibold", offset === m ? "bg-accent text-accent-ink" : "bg-card-2")}
            >
              {m === 0 ? "Now" : `−${m}m`}
            </button>
          ))}
        </div>
        <div className="-mt-3 text-center text-sm text-muted">Pumped at {formatTime(pumpedAt())}</div>
        <Button
          className="h-16 w-full text-lg"
          disabled={ml <= 0}
          onClick={() => {
            logPump({ amountMl: ml, location, pumpedAt: pumpedAt() });
            onClose();
          }}
        >
          Save
        </Button>
      </div>
    </Sheet>
  );
}
