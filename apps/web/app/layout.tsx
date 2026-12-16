import type { Metadata, Viewport } from "next";
import { API_URL, SITE_URL } from "@/lib/env";
import { beVietnamPro, chakraPetch, jetBrainsMono, unbounded } from "./fonts";
import { SkipLink } from "@/components/site/skip-link";
import { Providers } from "./providers";
import "./globals.css";

const title = "DSUC — Cộng đồng builder Solana tại Đà Nẵng";
const description =
  "DUT Superteam University Club: CLB sinh viên Solana của Đại học Bách khoa – Đại học Đà Nẵng. Cùng nhau học, build và ship sản phẩm trên Solana, không cần kinh nghiệm.";
const defaultOgImage = {
  url: "/images/act-08.jpg",
  width: 1500,
  height: 845,
  alt: "DSUC — DUT Superteam University Club tại Đại học Bách khoa Đà Nẵng",
};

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
    images: [defaultOgImage],
  },
  twitter: {
    card: "summary_large_image",
    site: "@dsuc_sol",
    title,
    description,
    images: [defaultOgImage],
  },
  applicationName: "DSUC",
};

export const viewport: Viewport = {
  themeColor: "#07090c",
  colorScheme: "dark",
};

function originOf(url: string): string | null {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.origin : null;
  } catch {
    return null;
  }
}

export default function RootLayout({ children }: LayoutProps<"/">) {
  const apiOrigin = originOf(API_URL);
  return (
    <html
      lang="vi"
      data-scroll-behavior="smooth"
      className={`${beVietnamPro.variable} ${unbounded.variable} ${jetBrainsMono.variable} ${chakraPetch.variable} h-full antialiased`}
    >
      {apiOrigin && (
        <head>
          <link rel="dns-prefetch" href={apiOrigin} />
          <link rel="preconnect" href={apiOrigin} crossOrigin="anonymous" />
        </head>
      )}
      <body className="flex min-h-full flex-col">
        <Providers>
          <SkipLink />
          {children}
        </Providers>
      </body>
    </html>
  );
}
