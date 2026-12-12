export function formatClock(d: Date): { time: string; ampm: string } {
  const s = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  const m = s.match(/^(.*?)\s*([AP]\.?M\.?)$/i);
  return m ? { time: m[1], ampm: m[2].replace(/\./g, "").toUpperCase() } : { time: s, ampm: "" };
}

export function formatTime(d: Date | string): string {
  const x = typeof d === "string" ? new Date(d) : d;
  return x.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }).replace(/\s?([AP])\.?M\.?/i, (_, a) => a.toLowerCase());
}

/** "tomorrow 8 PM", "today 3:15 PM", "Dec 14 8 AM" */
export function formatRelativeDay(d: Date | string, now = new Date()): string {
  const x = typeof d === "string" ? new Date(d) : d;
  const day = (a: Date) => new Date(a.getFullYear(), a.getMonth(), a.getDate()).getTime();
  const diff = Math.round((day(x) - day(now)) / 86_400_000);
  const time = x.toLocaleTimeString([], { hour: "numeric", minute: x.getMinutes() ? "2-digit" : undefined });
  if (diff === 0) return `today ${time}`;
  if (diff === 1) return `tomorrow ${time}`;
  if (diff === -1) return `yesterday ${time}`;
  return `${x.toLocaleDateString([], { month: "short", day: "numeric" })} ${time}`;
}

export function formatDate(d: Date | string): string {
  const x = typeof d === "string" ? new Date(d) : d;
  return x.toLocaleDateString([], { month: "short", day: "numeric" });
}

export function timeAgo(d: Date | string, now = new Date()): string {
  const x = typeof d === "string" ? new Date(d) : d;
  const min = Math.max(0, Math.round((now.getTime() - x.getTime()) / 60_000));
  if (min < 1) return "just now";
  if (min < 60) return `${min}m ago`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (h < 24) return m ? `${h}h ${m}m ago` : `${h}h ago`;
  const days = Math.floor(h / 24);
  return `${days}d ago`;
}

/** "6 days", "2 weeks 3 days", "5 weeks" */
export function formatAge(birthDate: string, now = new Date()): string {
  const [y, m, d] = birthDate.split("-").map(Number);
  const birth = new Date(y, m - 1, d);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const days = Math.max(0, Math.round((today.getTime() - birth.getTime()) / 86_400_000));
  if (days < 14) return `${days} day${days === 1 ? "" : "s"}`;
  const w = Math.floor(days / 7);
  const r = days % 7;
  return r ? `${w} weeks ${r} day${r === 1 ? "" : "s"}` : `${w} weeks`;
}

/** Value for <input type="datetime-local"> in local time. */
export function toLocalInput(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function toLocalDateInput(d: Date): string {
  return toLocalInput(d).slice(0, 10);
}
