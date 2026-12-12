"use client";
import { useState } from "react";
import { useCora } from "@/lib/store";
import { Button } from "./ui";

export function Onboarding() {
  const { createHousehold, signOut, session } = useCora();
  const [name, setName] = useState("Cora");
  const [birth, setBirth] = useState("2026-12-06");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  return (
    <main className="flex min-h-dvh items-center justify-center px-6 pt-safe pb-safe">
      <div className="card w-full max-w-sm space-y-4 p-7">
        <h1 className="text-2xl font-bold tracking-tight">Set up your household</h1>
        <p className="text-[15px] text-muted">
          If your partner already set this up, ask them to invite <b>{session?.user.email}</b> from Settings, then reopen the app.
        </p>
        <label className="block">
          <span className="text-[13px] font-medium text-muted">Baby&apos;s name</span>
          <input value={name} onChange={(e) => setName(e.target.value)} className="mt-1 h-12 w-full rounded-2xl bg-card-2 px-4 text-lg outline-none" />
        </label>
        <label className="block">
          <span className="text-[13px] font-medium text-muted">Birth date</span>
          <input type="date" value={birth} onChange={(e) => setBirth(e.target.value)} className="mt-1 h-12 w-full rounded-2xl bg-card-2 px-4 text-lg outline-none" />
        </label>
        <Button
          className="h-14 w-full text-lg"
          disabled={busy || !name || !birth}
          onClick={async () => {
            setBusy(true);
            setErr(null);
            try {
              await createHousehold(name.trim(), birth);
            } catch (e) {
              setErr((e as Error).message);
            }
            setBusy(false);
          }}
        >
          {busy ? "Creating…" : "Create"}
        </Button>
        {err && <p className="text-sm text-red">{err}</p>}
        <button type="button" onClick={() => void signOut()} className="w-full py-2 text-sm text-muted">
          Sign out
        </button>
      </div>
    </main>
  );
}
