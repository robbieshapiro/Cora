"use client";
import { useEffect, useState } from "react";
import { useCora } from "@/lib/store";
import { cx } from "./ui";

export function UndoToast({ className }: { className?: string }) {
  const { toast, dismissToast } = useCora();
  const [left, setLeft] = useState(10);

  useEffect(() => {
    if (!toast) return;
    const tick = () => {
      const s = Math.ceil((toast.until - Date.now()) / 1000);
      if (s <= 0) dismissToast();
      else setLeft(s);
    };
    tick();
    const id = setInterval(tick, 250);
    return () => clearInterval(id);
  }, [toast, dismissToast]);

  if (!toast) return null;
  return (
    <div className={cx("pointer-events-none fixed inset-x-0 z-40 flex justify-center px-4", className)}>
      <div key={toast.id} className="fade-in pointer-events-auto flex items-center gap-4 rounded-full bg-ink py-2 pl-5 pr-2 text-bg shadow-2xl">
        <span className="text-[15px] font-medium">{toast.message}</span>
        {toast.undo && (
          <button
            type="button"
            onClick={() => {
              toast.undo?.();
              dismissToast();
            }}
            className="pressable rounded-full bg-white/15 px-4 py-2 text-[15px] font-semibold"
          >
            Undo <span className="tabular opacity-60">{left}</span>
          </button>
        )}
      </div>
    </div>
  );
}
