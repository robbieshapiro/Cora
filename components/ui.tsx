"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { SyncState } from "@/lib/store";

export function cx(...xs: (string | false | null | undefined)[]) {
  return xs.filter(Boolean).join(" ");
}

export function Button({
  children,
  onClick,
  variant = "primary",
  className,
  disabled,
  type = "button",
}: {
  children: ReactNode;
  onClick?: () => void;
  variant?: "primary" | "soft" | "ghost" | "danger";
  className?: string;
  disabled?: boolean;
  type?: "button" | "submit";
}) {
  const styles = {
    primary: "bg-accent text-accent-ink",
    soft: "bg-accent-soft text-accent-strong",
    ghost: "bg-card-2 text-ink",
    danger: "bg-red-soft text-red",
  }[variant];
  return (
    <button
      type={type}
      disabled={disabled}
      onClick={onClick}
      className={cx("pressable rounded-2xl font-semibold disabled:opacity-40", styles, className)}
    >
      {children}
    </button>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  className,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  className?: string;
}) {
  return (
    <div className={cx("flex rounded-2xl bg-card-2 p-1", className)}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          className={cx(
            "flex-1 rounded-xl py-2.5 text-[15px] font-semibold transition-all",
            value === o.value ? "bg-card text-ink shadow-card" : "text-muted",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Stepper({
  label,
  display,
  onMinus,
  onPlus,
  big,
}: {
  label?: string;
  display: string;
  onMinus: () => void;
  onPlus: () => void;
  big?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-4">
      <RoundBtn onClick={onMinus} label="Less">−</RoundBtn>
      <div className="text-center">
        {label && <div className="text-[13px] font-medium text-muted">{label}</div>}
        <div className={cx("tabular font-semibold tracking-tight", big ? "text-5xl" : "text-3xl")} style={{ fontFamily: "var(--font-rounded)" }}>
          {display}
        </div>
      </div>
      <RoundBtn onClick={onPlus} label="More">+</RoundBtn>
    </div>
  );
}

function RoundBtn({ children, onClick, label }: { children: ReactNode; onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="pressable flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-accent-soft text-3xl font-medium text-accent-strong"
    >
      {children}
    </button>
  );
}

export function SyncDot({ state, className }: { state: SyncState; className?: string }) {
  const color = { synced: "bg-green", pending: "bg-amber", offline: "bg-muted", error: "bg-red" }[state];
  const label = { synced: "Synced", pending: "Syncing", offline: "Offline, saving locally", error: "Sync error" }[state];
  return (
    <span className={cx("inline-flex items-center gap-2", className)} title={label} aria-label={label}>
      <span className={cx("h-2.5 w-2.5 rounded-full", color, state === "pending" && "animate-pulse")} />
    </span>
  );
}

/**
 * Bottom sheet. Slides up, closes on backdrop tap or a swipe down on the handle/header.
 * On wide screens it becomes a centered card so the iPad doesn't get a 1200px-wide sheet.
 */
export function Sheet({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title?: string;
  children: ReactNode;
}) {
  const [mounted, setMounted] = useState(false);
  const [visible, setVisible] = useState(false);
  const [drag, setDrag] = useState(0);
  const startY = useRef<number | null>(null);

  useEffect(() => setMounted(true), []);
  useEffect(() => {
    if (open) {
      setDrag(0);
      requestAnimationFrame(() => setVisible(true));
    } else setVisible(false);
  }, [open]);

  if (!mounted || (!open && !visible)) return null;

  const onDown = (e: React.PointerEvent) => {
    startY.current = e.clientY;
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
  };
  const onMove = (e: React.PointerEvent) => {
    if (startY.current == null) return;
    setDrag(Math.max(0, e.clientY - startY.current));
  };
  const onUp = () => {
    if (startY.current == null) return;
    startY.current = null;
    if (drag > 90) onClose();
    else setDrag(0);
  };

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center md:items-center" onTransitionEnd={() => !open && setVisible(false)}>
      <div
        className={cx("absolute inset-0 bg-black/30 transition-opacity duration-300", visible && open ? "opacity-100" : "opacity-0")}
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        className={cx(
          "relative w-full max-w-xl rounded-t-[32px] bg-card px-5 pb-safe shadow-2xl md:rounded-[32px] md:pb-6",
          startY.current == null && "transition-transform duration-300 ease-[cubic-bezier(0.32,0.72,0,1)]",
        )}
        style={{ transform: visible && open ? `translateY(${drag}px)` : "translateY(110%)" }}
      >
        <div className="touch-none pt-2.5" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
          <div className="mx-auto h-1.5 w-10 rounded-full bg-line" style={{ background: "var(--muted)", opacity: 0.3 }} />
          {title && <h2 className="pb-1 pt-4 text-xl font-semibold tracking-tight">{title}</h2>}
        </div>
        <div className="max-h-[80dvh] overflow-y-auto pb-2 pt-2">{children}</div>
      </div>
    </div>,
    document.body,
  );
}

export function Chip({ active, onClick, children }: { active?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cx(
        "pressable rounded-full px-4 py-2 text-[15px] font-medium",
        active ? "bg-accent text-accent-ink" : "bg-card-2 text-ink",
      )}
    >
      {children}
    </button>
  );
}
