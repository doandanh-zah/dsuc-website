import type { Metadata } from "next";
import { Suspense } from "react";
import { VerifyView } from "@/components/verify/verify-view";
import { Logo } from "@/components/site/logo";
import { formatCertificateDate, normalizeCertificateCode, verifyHref } from "@/lib/academy/certificate";
import { loadCertificate } from "@/lib/academy/certificate-server";

// Public certificate check: outside the (protected) group, no sign-in needed.
// Metadata (title, description, share image) is built on the server so a shared link shows the
// holder and the course; the page body checks the code again in the browser.

// The code comes from the URL, and the root providers read the pathname (Privy loading), so the
// route cannot have a static shell: render it per request instead of streaming into one.
export const instant = false;

const GENERIC_DESCRIPTION = "Kiểm tra chứng chỉ khoá học do DUT Superteam University Club (DSUC) cấp.";

export async function generateMetadata({ params }: PageProps<"/verify/[code]">): Promise<Metadata> {
  const { code: raw } = await params;
  const code = normalizeCertificateCode(safeDecode(raw));
  const cert = await loadCertificate(code);
  const valid = cert?.status === "valid" ? cert : null;
  const title = valid ? `Chứng chỉ ${valid.course.title} · ${valid.holder_name}` : "Xác minh chứng chỉ";
  const description = valid
    ? `${valid.holder_name} đã hoàn thành khoá học “${valid.course.title}” tại DSUC, cấp ngày ${formatCertificateDate(valid.issued_at)}. Mã ${valid.code}.`
    : GENERIC_DESCRIPTION;
  return {
    title,
    description,
    // The page shows a real person's name: keep it out of search results (not in the sitemap either).
    robots: { index: false, follow: false },
    alternates: { canonical: verifyHref(code) },
    openGraph: { type: "website", locale: "vi_VN", siteName: "DSUC", url: verifyHref(code), title, description },
    twitter: { card: "summary_large_image", site: "@dsuc_sol", title, description },
  };
}

function safeDecode(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

async function Body({ params }: { params: PageProps<"/verify/[code]">["params"] }) {
  const { code } = await params;
  return <VerifyView key={code} rawCode={code} />;
}

export default function Page({ params }: PageProps<"/verify/[code]">) {
  return (
    <>
      <header className="flex items-center gap-4 p-4 md:gap-6 md:px-8 md:py-6">
        <span aria-hidden="true" className="h-px flex-1 bg-line" />
        <Logo />
        <span aria-hidden="true" className="h-px flex-1 bg-line" />
      </header>
      <main className="relative isolate flex-1 overflow-clip px-4 pt-8 pb-12 md:px-6 md:pt-[72px] md:pb-[120px]">
        <div className="mx-auto flex w-full max-w-[760px] flex-col items-center gap-4 md:gap-5">
          <Suspense fallback={<div aria-busy="true" aria-label="Đang kiểm tra chứng chỉ" className="h-[420px] w-full md:h-[360px]" />}>
            <Body params={params} />
          </Suspense>
        </div>
      </main>
    </>
  );
}
