import type { Metadata, Viewport } from "next";
import "./globals.css";
import { CoraProvider } from "@/lib/store";
import { ThemeController } from "@/components/ThemeController";
import { ServiceWorker } from "@/components/ServiceWorker";

export const metadata: Metadata = {
  title: "Cora",
  description: "Feeds, diapers and milk stash for Cora",
  appleWebApp: { capable: true, title: "Cora", statusBarStyle: "black-translucent" },
  icons: { icon: "/icon-192.png", apple: "/apple-touch-icon.png" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f6f4ef" },
    { media: "(prefers-color-scheme: dark)", color: "#0f1211" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <CoraProvider>
          <ThemeController />
          <ServiceWorker />
          {children}
        </CoraProvider>
      </body>
    </html>
  );
}
