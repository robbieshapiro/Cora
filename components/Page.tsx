"use client";
import Link from "next/link";
import type { ReactNode } from "react";
import { UndoToast } from "./UndoToast";

/** Simple pushed-screen chrome for Settings / Stash. */
export function Page({ title, children, back = "/" }: { title: string; children: ReactNode; back?: string }) {
  return (
    <div className="min-h-dvh pt-safe pb-safe pl-safe pr-safe">
      <div className="mx-auto max-w-2xl px-4 pb-16">
        <header className="sticky top-0 z-10 -mx-4 flex items-center justify-between bg-bg/85 px-4 py-3 backdrop-blur-xl">
          <Link href={back} className="pressable -ml-2 rounded-xl px-2 py-1 text-[17px] font-medium text-accent-strong">
            ‹ Back
          </Link>
          <h1 className="text-[17px] font-semibold">{title}</h1>
          <span className="w-14" />
        </header>
        <div className="space-y-6 pt-2">{children}</div>
      </div>
      <UndoToast className="bottom-8" />
    </div>
  );
}

export function Group({ title, children, footer }: { title?: string; children: ReactNode; footer?: ReactNode }) {
  return (
    <section>
      {title && <h2 className="mb-2 px-4 text-[13px] font-semibold uppercase tracking-wider text-muted">{title}</h2>}
      <div className="card divide-y divide-line overflow-hidden" style={{ borderRadius: 20 }}>
        {children}
      </div>
      {footer && <p className="mt-2 px-4 text-[13px] text-muted">{footer}</p>}
    </section>
  );
}

export function Row({ label, sub, children }: { label: ReactNode; sub?: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex min-h-14 items-center justify-between gap-3 px-4 py-2.5">
      <div>
        <div className="text-[17px]">{label}</div>
        {sub && <div className="text-[13px] text-muted">{sub}</div>}
      </div>
      <div className="flex shrink-0 items-center gap-2">{children}</div>
    </div>
  );
}

export function MiniStepper({ value, onMinus, onPlus }: { value: string; onMinus: () => void; onPlus: () => void }) {
  return (
    <div className="flex items-center gap-1">
      <button type="button" onClick={onMinus} className="pressable h-9 w-9 rounded-full bg-card-2 text-xl">
        −
      </button>
      <span className="tabular min-w-20 text-center text-[17px] font-semibold">{value}</span>
      <button type="button" onClick={onPlus} className="pressable h-9 w-9 rounded-full bg-card-2 text-xl">
        +
      </button>
    </div>
  );
}
