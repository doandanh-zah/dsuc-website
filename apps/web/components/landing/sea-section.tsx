"use client";

import Image from "next/image";
import { SeaStage } from "@/components/landing/sea-stage";
import { useLocale } from "@/lib/i18n";
import { getLandingCopy } from "@/lib/i18n/landing";

/**
 * The sea of light points. A still image is always there (it is also the fallback
 * for reduced motion and for browsers without WebGL2); the live scene fades in over it.
 */
export function SeaSection({ id }: { id: string }) {
  const { locale } = useLocale();
  return (
    <section
      id={id}
      aria-label={getLandingCopy(locale).seaAria}
      className="relative overflow-hidden bg-[#02040b]"
      style={{ height: "calc(560px + 260 * var(--fluid))" }}
    >
      <Image
        src="/images/sea-fallback.jpg"
        alt=""
        fill
        quality={85}
        sizes="100vw"
        className="object-cover max-md:hidden"
      />
      <Image
        src="/images/sea-fallback-mobile.jpg"
        alt=""
        fill
        quality={85}
        sizes="100vw"
        className="object-cover md:hidden"
      />
      <SeaStage />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          backgroundImage:
            "linear-gradient(180deg, rgb(0, 0, 0) 0%, rgba(0, 0, 0, 0) 25%, rgba(0, 0, 0, 0) 80%, var(--bg) 100%)",
        }}
      />
    </section>
  );
}
