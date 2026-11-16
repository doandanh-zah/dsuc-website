import type { Metadata } from "next";
import { beVietnamPro, chakraPetch } from "./fonts";
import "./globals.css";

export const metadata: Metadata = {
  title: "dsuc.website",
  description: "DUT Superteam University Club: portfolio và Academy.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="vi"
      className={`${beVietnamPro.variable} ${chakraPetch.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
