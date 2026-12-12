"use client";
import { useCallback, useEffect, useRef, useState } from "react";

/** Current time, ticking every `ms`. Aligns to the next minute so clocks flip on time. */
export function useNow(ms = 15_000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const tick = () => setNow(new Date());
    const align = setTimeout(() => {
      tick();
      const id = setInterval(tick, ms);
      cleanup = () => clearInterval(id);
    }, 60_000 - (Date.now() % 60_000));
    let cleanup = () => clearTimeout(align);
    const vis = () => document.visibilityState === "visible" && tick();
    document.addEventListener("visibilitychange", vis);
    return () => {
      cleanup();
      clearTimeout(align);
      document.removeEventListener("visibilitychange", vis);
    };
  }, [ms]);
  return now;
}

export function useMediaQuery(q: string): boolean | null {
  const [match, setMatch] = useState<boolean | null>(null);
  useEffect(() => {
    const m = window.matchMedia(q);
    const on = () => setMatch(m.matches);
    on();
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, [q]);
  return match;
}

/** Keep the screen on. iOS drops the lock whenever the page is hidden, so re-acquire on return. */
export function useWakeLock(enabled: boolean) {
  useEffect(() => {
    if (!enabled || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let cancelled = false;
    const acquire = async () => {
      try {
        if (document.visibilityState !== "visible" || cancelled) return;
        lock = await navigator.wakeLock.request("screen");
      } catch {
        /* denied (low power mode); Auto-Lock: Never covers this */
      }
    };
    void acquire();
    const vis = () => void acquire();
    document.addEventListener("visibilitychange", vis);
    // iOS sometimes needs a user gesture; retry on the first tap.
    window.addEventListener("pointerdown", vis, { once: true });
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", vis);
      void lock?.release().catch(() => {});
    };
  }, [enabled]);
}

const toMinutes = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + (m || 0);
};

/** True between night_start and night_end (handles windows that cross midnight). */
export function isNight(now: Date, start = "21:00", end = "07:00"): boolean {
  const m = now.getHours() * 60 + now.getMinutes();
  const s = toMinutes(start);
  const e = toMinutes(end);
  return s <= e ? m >= s && m < e : m >= s || m < e;
}

/** Tiny periodic offset so static pixels don't sit still on an always-on screen. */
export function useBurnInShift(enabled: boolean, every = 180_000, max = 4) {
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  useEffect(() => {
    if (!enabled) {
      setOffset({ x: 0, y: 0 });
      return;
    }
    const id = setInterval(() => {
      setOffset({ x: Math.round((Math.random() * 2 - 1) * max), y: Math.round((Math.random() * 2 - 1) * max) });
    }, every);
    return () => clearInterval(id);
  }, [enabled, every, max]);
  return offset;
}

/** Night "wake": any tap brightens for `ms`. */
export function useTapToWake(active: boolean, ms = 30_000) {
  const [awake, setAwake] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (!active) {
      setAwake(false);
      return;
    }
    const wake = (e: PointerEvent) => {
      // Taps on controls (FED, sheets) do their own thing without swapping the layout under the finger.
      if ((e.target as Element | null)?.closest?.("button, a, input, [role=dialog]")) return;
      setAwake(true);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setAwake(false), ms);
    };
    window.addEventListener("pointerdown", wake, { capture: true });
    return () => {
      window.removeEventListener("pointerdown", wake, { capture: true });
      if (timer.current) clearTimeout(timer.current);
    };
  }, [active, ms]);
  return awake;
}

/** Long press (default 500ms) with a regular tap fallback. */
export function useLongPress(onLong: () => void, onTap?: () => void, ms = 500) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fired = useRef(false);
  const start = useRef<{ x: number; y: number } | null>(null);

  const clear = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };

  const onPointerDown = useCallback(
    (e: React.PointerEvent) => {
      fired.current = false;
      start.current = { x: e.clientX, y: e.clientY };
      clear();
      timer.current = setTimeout(() => {
        fired.current = true;
        navigator.vibrate?.(10);
        onLong();
      }, ms);
    },
    [onLong, ms],
  );
  const onPointerMove = useCallback((e: React.PointerEvent) => {
    if (!start.current) return;
    if (Math.hypot(e.clientX - start.current.x, e.clientY - start.current.y) > 10) clear();
  }, []);
  const onPointerUp = useCallback(() => {
    clear();
    if (!fired.current) onTap?.();
    start.current = null;
  }, [onTap]);
  const onPointerLeave = useCallback(() => {
    clear();
    start.current = null;
  }, []);

  return {
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onPointerLeave,
    onPointerCancel: onPointerLeave,
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  };
}
