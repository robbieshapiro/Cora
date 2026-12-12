"use client";
import { useEffect } from "react";
import { useCora } from "@/lib/store";
import { isNight, useMediaQuery, useNow } from "@/lib/hooks";

/** Dark theme when the system is dark, or during the configured night hours. */
export function ThemeController() {
  const { settings } = useCora();
  const now = useNow(60_000);
  const systemDark = useMediaQuery("(prefers-color-scheme: dark)");
  const night = settings ? isNight(now, settings.night_start, settings.night_end) : false;
  const dark = !!systemDark || night;
  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
    const meta = document.querySelector('meta[name="theme-color"]:not([media])') ?? document.head.appendChild(Object.assign(document.createElement("meta"), { name: "theme-color" }));
    meta.setAttribute("content", dark ? "#0f1211" : "#f6f4ef");
  }, [dark]);
  return null;
}
