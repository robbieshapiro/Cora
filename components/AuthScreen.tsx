"use client";
import { useState } from "react";
import { supabase } from "@/lib/supabase";
import { Button } from "./ui";

/**
 * Magic link sign-in. On iOS a home-screen app doesn't share storage with Safari,
 * so tapping the link would sign in Safari, not the app. Typing the 6-digit code
 * from the same email signs in right here.
 */
export function AuthScreen() {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [stage, setStage] = useState<"email" | "code">("email");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const send = async () => {
    setBusy(true);
    setMsg(null);
    const { error } = await supabase().auth.signInWithOtp({
      email: email.trim(),
      options: { emailRedirectTo: window.location.origin, shouldCreateUser: true },
    });
    setBusy(false);
    if (error) setMsg(error.message);
    else setStage("code");
  };

  const verify = async () => {
    setBusy(true);
    setMsg(null);
    const { error } = await supabase().auth.verifyOtp({ email: email.trim(), token: code.trim(), type: "email" });
    setBusy(false);
    if (error) setMsg(error.message);
  };

  return (
    <main className="flex min-h-dvh items-center justify-center px-6 pt-safe pb-safe">
      <div className="card w-full max-w-sm p-7">
        <h1 className="text-3xl font-bold tracking-tight">Cora</h1>
        <p className="mt-1 text-muted">Sign in with your email.</p>
        {stage === "email" ? (
          <form
            className="mt-6 space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              void send();
            }}
          >
            <input
              type="email"
              inputMode="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="h-14 w-full rounded-2xl bg-card-2 px-4 text-lg outline-none focus:ring-2 focus:ring-accent"
            />
            <Button type="submit" className="h-14 w-full text-lg" disabled={busy || !email}>
              {busy ? "Sending…" : "Email me a code"}
            </Button>
          </form>
        ) : (
          <form
            className="mt-6 space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              void verify();
            }}
          >
            <p className="text-[15px] text-muted">
              Enter the 6-digit code sent to <span className="font-semibold text-ink">{email}</span>. On a computer you can also just click the link.
            </p>
            <input
              inputMode="numeric"
              autoComplete="one-time-code"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
              placeholder="123456"
              className="tabular h-14 w-full rounded-2xl bg-card-2 px-4 text-center text-2xl tracking-[0.4em] outline-none focus:ring-2 focus:ring-accent"
            />
            <Button type="submit" className="h-14 w-full text-lg" disabled={busy || code.length < 6}>
              {busy ? "Checking…" : "Sign in"}
            </Button>
            <button type="button" className="w-full py-2 text-sm text-muted" onClick={() => setStage("email")}>
              Use a different email
            </button>
          </form>
        )}
        {msg && <p className="mt-3 text-sm text-red">{msg}</p>}
      </div>
    </main>
  );
}
