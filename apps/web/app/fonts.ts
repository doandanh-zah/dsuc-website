import { Be_Vietnam_Pro, Chakra_Petch, JetBrains_Mono, Unbounded } from "next/font/google";

// Body text.
export const beVietnamPro = Be_Vietnam_Pro({
  weight: ["400", "500", "600"],
  subsets: ["vietnamese", "latin"],
  display: "swap",
  variable: "--font-be-vietnam-pro",
});

// Display: headlines, chapter words, the footer wordmark.
export const unbounded = Unbounded({
  weight: ["700", "900"],
  subsets: ["vietnamese", "latin"],
  display: "swap",
  variable: "--font-unbounded",
});

// Labels, nav, buttons, captions.
export const jetBrainsMono = JetBrains_Mono({
  weight: ["400", "500"],
  subsets: ["vietnamese", "latin"],
  display: "swap",
  variable: "--font-jetbrains-mono",
});

// Logo wordmark and the footer slogan (Figma: Wordmark, Heading/H3).
export const chakraPetch = Chakra_Petch({
  weight: ["600", "700"],
  subsets: ["vietnamese", "latin"],
  display: "swap",
  variable: "--font-chakra-petch",
});
