"use client";
import { useEffect, useState } from "react";
import { useCora } from "@/lib/store";
import type { CoraEvent } from "@/lib/types";
import { DateTimeField, TimePicker } from "./TimePicker";
import { Button, Chip, Segmented, Sheet } from "./ui";

const COLORS = ["yellow", "green", "brown", "black", "red", "white"];
const CONSISTENCY = ["runny", "loose", "seedy", "mucousy", "soft", "solid"];
type Kind = "wet" | "dirty" | "both";

export function DiaperSheet({ open, onClose, edit }: { open: boolean; onClose: () => void; edit?: CoraEvent | null }) {
  const { logDiaper, updateDiaper, deleteEvent } = useCora();
  const [kind, setKind] = useState<Kind>("dirty");
  const [color, setColor] = useState<string | null>(null);
  const [consistency, setConsistency] = useState<string | null>(null);
  const [at, setAt] = useState(() => new Date());
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (edit) {
      const d = edit.details ?? {};
      setKind(d.wet && d.dirty ? "both" : d.dirty ? "dirty" : "wet");
      setColor((d.color as string) ?? null);
      setConsistency((d.consistency as string) ?? null);
      setAt(new Date(edit.start_at));
    } else {
      setKind("dirty");
      setColor(null);
      setConsistency(null);
      setAt(new Date());
    }
    setConfirmDelete(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, edit?.id]);

  const dirty = kind !== "wet";
  const save = () => {
    const payload = { wet: kind !== "dirty", dirty, color: dirty ? color : null, consistency: dirty ? consistency : null };
    if (edit) updateDiaper(edit.id, { ...payload, startAt: at });
    else logDiaper({ ...payload, color: payload.color ?? undefined, consistency: payload.consistency ?? undefined, at });
    onClose();
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={edit ? "Edit diaper" : "Log diaper"}
      footer={
        <div className="space-y-2">
          <Button className="h-16 w-full text-lg" onClick={save}>
            {edit ? "Save changes" : `Save ${kind === "both" ? "wet + dirty" : kind} diaper`}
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
              {confirmDelete ? "Tap again to delete" : "Delete diaper"}
            </Button>
          )}
        </div>
      }
    >
      <div className="space-y-5">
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
              <div className="mb-2 text-[13px] font-semibold uppercase tracking-wider text-muted">Color (optional)</div>
              <div className="flex flex-wrap gap-2">
                {COLORS.map((c) => (
                  <Chip key={c} active={color === c} onClick={() => setColor(color === c ? null : c)}>
                    {c[0].toUpperCase() + c.slice(1)}
                  </Chip>
                ))}
              </div>
            </div>
            <div>
              <div className="mb-2 text-[13px] font-semibold uppercase tracking-wider text-muted">Consistency (optional)</div>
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
        {edit ? <DateTimeField value={at} onChange={setAt} /> : <TimePicker value={at} onChange={setAt} label="Changed at" />}
      </div>
    </Sheet>
  );
}
