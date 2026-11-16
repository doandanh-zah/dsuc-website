import { Be_Vietnam_Pro, Chakra_Petch } from "next/font/google";

// Body text.
export const beVietnamPro = Be_Vietnam_Pro({
  weight: ["400", "500"],
  subsets: ["vietnamese", "latin"],
  display: "swap",
  variable: "--font-be-vietnam-pro",
});

// Headings and display text.
export const chakraPetch = Chakra_Petch({
  weight: ["600", "700"],
  subsets: ["vietnamese", "latin"],
  display: "swap",
  variable: "--font-chakra-petch",
});
