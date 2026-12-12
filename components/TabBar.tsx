"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { GearIcon } from "./TopBar";
import { cx } from "./ui";

const TABS: { href: string; label: string; icon: ReactNode }[] = [
  { href: "/", label: "Home", icon: <HomeIcon /> },
  { href: "/history", label: "History", icon: <ListIcon /> },
  { href: "/stash", label: "Stash", icon: <BoxIcon /> },
  { href: "/settings", label: "Settings", icon: <GearIcon className="h-6 w-6" /> },
];

export function TabBar() {
  const path = usePathname();
  return (
    <nav className="flex border-t border-line bg-card/95 pb-safe backdrop-blur-xl">
      {TABS.map((t) => {
        const active = t.href === "/" ? path === "/" : path.startsWith(t.href);
        return (
          <Link
            key={t.href}
            href={t.href}
            className={cx(
              "flex flex-1 flex-col items-center gap-0.5 pb-1.5 pt-2 text-[11px] font-semibold",
              active ? "text-accent-strong" : "text-muted",
            )}
          >
            {t.icon}
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}

/** Labeled nav buttons for the iPad top bar. */
export function NavButtons({ className }: { className?: string }) {
  return (
    <div className={cx("flex gap-2", className)}>
      {TABS.slice(1).map((t) => (
        <Link
          key={t.href}
          href={t.href}
          className="pressable flex h-12 items-center gap-2 rounded-full bg-card px-4 text-[16px] font-semibold text-ink shadow-card"
        >
          <span className="text-accent-strong">{t.icon}</span>
          {t.label}
        </Link>
      ))}
    </div>
  );
}

function HomeIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinejoin="round" className="h-6 w-6" aria-hidden>
      <path d="M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-4.5v-6h-5v6H5a1 1 0 0 1-1-1v-9.5Z" />
    </svg>
  );
}
export function ListIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" className="h-6 w-6" aria-hidden>
      <path d="M9 6h11M9 12h11M9 18h11" />
      <circle cx="4.5" cy="6" r="1" fill="currentColor" />
      <circle cx="4.5" cy="12" r="1" fill="currentColor" />
      <circle cx="4.5" cy="18" r="1" fill="currentColor" />
    </svg>
  );
}
function BoxIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinejoin="round" className="h-6 w-6" aria-hidden>
      <rect x="5" y="3" width="14" height="18" rx="2.5" />
      <path d="M5 10h14M9 6.5h2M9 13.5h2" strokeLinecap="round" />
    </svg>
  );
}
