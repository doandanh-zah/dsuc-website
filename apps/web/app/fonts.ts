import localFont from "next/font/local";

// Self-hosted subsets of the Google Fonts families (SIL OFL 1.1, licences in assets/fonts/): one
// file per weight holding Latin + Vietnamese only. next/font/google ships Latin-ext as a separate
// file whose range overlaps Vietnamese letters (ă, đ, ơ, ư…), so every page downloaded it too
// (118 KB for Unbounded alone). How the files were made: docs/DECISIONS.md (2026-11-18, font).

// Body text.
export const beVietnamPro = localFont({
  src: [
    { path: "../assets/fonts/be-vietnam-pro-400.woff2", weight: "400", style: "normal" },
    { path: "../assets/fonts/be-vietnam-pro-500.woff2", weight: "500", style: "normal" },
    { path: "../assets/fonts/be-vietnam-pro-600.woff2", weight: "600", style: "normal" },
  ],
  display: "swap",
  preload: false,
  variable: "--font-be-vietnam-pro",
});

// Display: headlines, chapter words, the footer wordmark. Variable font limited to 700–900.
// Preloaded: the landing headline (the LCP element) is set in it.
export const unbounded = localFont({
  src: "../assets/fonts/unbounded-700-900.woff2",
  weight: "700 900",
  style: "normal",
  display: "swap",
  variable: "--font-unbounded",
});

// Labels, nav, buttons, captions. Variable font limited to 400–500.
export const jetBrainsMono = localFont({
  src: "../assets/fonts/jetbrains-mono-400-500.woff2",
  weight: "400 500",
  style: "normal",
  display: "swap",
  preload: false,
  variable: "--font-jetbrains-mono",
});

// Logo wordmark and the footer slogan (Figma: Wordmark, Heading/H3).
export const chakraPetch = localFont({
  src: [
    { path: "../assets/fonts/chakra-petch-600.woff2", weight: "600", style: "normal" },
    { path: "../assets/fonts/chakra-petch-700.woff2", weight: "700", style: "normal" },
  ],
  display: "swap",
  preload: false,
  variable: "--font-chakra-petch",
});
