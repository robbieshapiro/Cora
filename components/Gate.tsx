"use client";
import type { ReactNode } from "react";
import { useCora } from "@/lib/store";
import { AuthScreen } from "./AuthScreen";
import { Onboarding } from "./Onboarding";
import { Button } from "./ui";

/** Shows sign-in / onboarding / errors until the household's data is loaded. */
export function Gate({ children }: { children: ReactNode }) {
  const { status, error, refresh } = useCora();
  if (status === "loading") {
    return (
      <main className="flex h-dvh items-center justify-center">
        <div className="h-3 w-3 animate-ping rounded-full bg-accent" />
      </main>
    );
  }
  if (status === "signedOut") return <AuthScreen />;
  if (status === "noHousehold") return <Onboarding />;
  if (status === "error") {
    return (
      <main className="flex h-dvh items-center justify-center px-6">
        <div className="card max-w-sm space-y-3 p-6 text-center">
          <p className="font-semibold">Couldn&apos;t load Cora</p>
          <p className="text-sm text-muted">{error}</p>
          <Button className="h-12 w-full" onClick={() => void refresh()}>
            Try again
          </Button>
        </div>
      </main>
    );
  }
  return <>{children}</>;
}
