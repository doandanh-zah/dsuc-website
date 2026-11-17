import type { Metadata, Viewport } from "next";
import { SITE_URL } from "@/lib/env";
import { beVietnamPro, chakraPetch, jetBrainsMono, unbounded } from "./fonts";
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
    images: [{ url: "/og.jpg", width: 1200, height: 630, alt: "DSUC: DUT Superteam University Club" }],
  },
  twitter: { card: "summary_large_image", title, description, images: ["/og.jpg"] },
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
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
