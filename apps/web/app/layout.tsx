import type { Metadata, Viewport } from "next";
import { SITE_URL } from "@/lib/env";
import { beVietnamPro, chakraPetch, jetBrainsMono, unbounded } from "./fonts";
import { SkipLink } from "@/components/site/skip-link";
import { Providers } from "./providers";
import "./globals.css";

const title = "DSUC — Cộng đồng builder Solana tại Đà Nẵng";
const description =
  "DUT Superteam University Club: CLB sinh viên Solana của Đại học Bách khoa – Đại học Đà Nẵng. Cùng nhau học, build và ship sản phẩm trên Solana, không cần kinh nghiệm.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: title, template: "%s · DSUC" },
  description,
  openGraph: {
    type: "website",
    locale: "vi_VN",
    siteName: "DSUC",
    url: "/",
    title,
    description,
  },
  // Images come from app/opengraph-image.tsx and app/twitter-image.tsx.
  twitter: { card: "summary_large_image", site: "@dsuc_sol", title, description },
  applicationName: "DSUC",
};

export const viewport: Viewport = {
  themeColor: "#07090c",
  colorScheme: "dark",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="vi"
      data-scroll-behavior="smooth"
      className={`${beVietnamPro.variable} ${unbounded.variable} ${jetBrainsMono.variable} ${chakraPetch.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col">
        <Providers>
          <SkipLink />
          {children}
        </Providers>
      </body>
    </html>
  );
}
