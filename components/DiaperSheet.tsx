"use client";
import { useEffect, useState } from "react";
import { useCora } from "@/lib/store";
import { Button, Chip, Segmented, Sheet } from "./ui";

const COLORS = ["yellow", "green", "brown", "black", "red", "white"];
const CONSISTENCY = ["runny", "loose", "seedy", "mucousy", "soft", "solid"];

export function DiaperSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { logDiaper } = useCora();
  const [kind, setKind] = useState<"wet" | "dirty" | "both">("dirty");
  const [color, setColor] = useState<string | null>(null);
  const [consistency, setConsistency] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setKind("dirty");
      setColor(null);
      setConsistency(null);
    }
  }, [open]);

  const dirty = kind !== "wet";
  return (
    <Sheet open={open} onClose={onClose} title="Diaper details">
      <div className="space-y-5 pt-2">
        <Segmented
          value={kind}
          onChange={setKind}
          options={[
            { value: "wet", label: "Wet" },
            { value: "dirty", label: "Dirty" },
            { value: "both", label: "Both" },
          ]}
        />
        {dirty && (
          <div className="fade-in space-y-4">
            <div>
              <div className="mb-2 text-[13px] font-medium text-muted">Color</div>
              <div className="flex flex-wrap gap-2">
                {COLORS.map((c) => (
                  <Chip key={c} active={color === c} onClick={() => setColor(color === c ? null : c)}>
                    {c[0].toUpperCase() + c.slice(1)}
                  </Chip>
                ))}
              </div>
            </div>
            <div>
              <div className="mb-2 text-[13px] font-medium text-muted">Consistency</div>
              <div className="flex flex-wrap gap-2">
                {CONSISTENCY.map((c) => (
                  <Chip key={c} active={consistency === c} onClick={() => setConsistency(consistency === c ? null : c)}>
                    {c[0].toUpperCase() + c.slice(1)}
                  </Chip>
                ))}
              </div>
            </div>
            {(color === "red" || color === "white" || color === "black") && (
              <p className="rounded-2xl bg-amber-soft p-3 text-sm text-ink">
                Red, white or black stool after the first few days is worth a call to your pediatrician.
              </p>
            )}
          </div>
        )}
        <Button
          className="h-16 w-full text-lg"
          onClick={() => {
            logDiaper({
              wet: kind !== "dirty",
              dirty,
              color: dirty ? color ?? undefined : undefined,
              consistency: dirty ? consistency ?? undefined : undefined,
            });
            onClose();
          }}
        >
          Save
        </Button>
      </div>
    </Sheet>
  );
}
