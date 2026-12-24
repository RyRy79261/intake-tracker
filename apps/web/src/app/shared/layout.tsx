import type { Metadata, Viewport } from "next";
import "@/app/globals.css";
import { APP_ORIGIN } from "@/lib/native-auth-link";
import { fontClasses } from "@/app/_fonts/plex";

/**
 * The doctor's pages have a root layout of their own: none of the app is
 * loaded here (no service worker, no local database, no sync, no shell), so
 * nothing stays on the doctor's computer. Always dark.
 */
export const metadata: Metadata = {
  metadataBase: new URL(APP_ORIGIN),
  title: "Shared health record",
  description: "A health record shared by a patient.",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
  formatDetection: { telephone: false, date: false, address: false, email: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#10121C",
  colorScheme: "dark",
};

export default function SharedLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className="dark">
      <head>
        <link rel="icon" href="/favicon.ico" sizes="any" />
      </head>
      <body className={`${fontClasses} font-sans antialiased`}>
        <main className="px-3 py-5 print:p-0">{children}</main>
      </body>
    </html>
  );
}
