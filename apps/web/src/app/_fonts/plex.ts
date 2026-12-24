import localFont from "next/font/local";

// Ward Console type: IBM Plex Sans for text, IBM Plex Mono for numbers.
// The variables feed --font-sans / --font-mono in @intake/ui/styles.css.
// Self-hosted static latin cuts (IBM Plex, SIL OFL 1.1, via Fontsource):
// the next/font/google files rendered with uneven glyph spacing in Chromium
// on Linux, and local files also keep builds independent of Google Fonts.
const plexSans = localFont({
  src: [
    { path: "./web/ibm-plex-sans-latin-400.woff2", weight: "400", style: "normal" },
    { path: "./web/ibm-plex-sans-latin-500.woff2", weight: "500", style: "normal" },
    { path: "./web/ibm-plex-sans-latin-600.woff2", weight: "600", style: "normal" },
  ],
  variable: "--font-plex-sans",
  display: "swap",
  fallback: ["-apple-system", "Segoe UI", "Roboto", "sans-serif"],
});

const plexMono = localFont({
  src: [
    { path: "./web/ibm-plex-mono-latin-400.woff2", weight: "400", style: "normal" },
    { path: "./web/ibm-plex-mono-latin-500.woff2", weight: "500", style: "normal" },
    { path: "./web/ibm-plex-mono-latin-600.woff2", weight: "600", style: "normal" },
  ],
  variable: "--font-plex-mono",
  display: "swap",
  fallback: ["ui-monospace", "Menlo", "Consolas", "monospace"],
});

/** For <body> of each root layout. */
export const fontClasses = `${plexSans.variable} ${plexMono.variable}`;
