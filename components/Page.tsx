"use client";
import Link from "next/link";
import type { ReactNode } from "react";
import { useMediaQuery } from "@/lib/hooks";
import { TabBar } from "./TabBar";
import { UndoToast } from "./UndoToast";
import { cx } from "./ui";

/**
 * Screen chrome for History / Stash / Settings. Top-level screens get the tab
 * bar on phones and a "Dashboard" button on the iPad. Sub-screens pass `back`.
 */
export function Page({ title, children, back, backLabel = "Back", action }: { title: string; children: ReactNode; back?: string; backLabel?: string; action?: ReactNode }) {
  const wide = useMediaQuery("(min-width: 900px) and (orientation: landscape)");
  const tabs = !back && wide === false;
  const href = back ?? "/";
  const label = back ? backLabel : "Dashboard";
  return (
    <div className={cx("flex flex-col pt-safe pl-safe pr-safe", tabs ? "h-dvh" : "min-h-dvh pb-safe")}>
      <div className={cx(tabs && "flex-1 overflow-y-auto overscroll-contain")}>
        <div className="mx-auto max-w-2xl px-4 pb-16">
          <header className="sticky top-0 z-10 -mx-4 grid grid-cols-[1fr_auto_1fr] items-center bg-bg/85 px-4 py-3 backdrop-blur-xl">
            <div>
              {!tabs && (
                <Link
                  href={href}
                  className="pressable inline-flex h-10 items-center rounded-full bg-card px-4 text-[16px] font-semibold text-accent-strong shadow-card"
                >
                  ‹ {label}
                </Link>
              )}
            </div>
            <h1 className="text-[17px] font-semibold">{title}</h1>
            <div className="flex justify-end">{action}</div>
          </header>
          <div className="space-y-6 pt-2">{children}</div>
        </div>
      </div>
      {tabs && <TabBar />}
      <UndoToast className={tabs ? "bottom-[calc(env(safe-area-inset-bottom)+72px)]" : "bottom-8"} />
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
