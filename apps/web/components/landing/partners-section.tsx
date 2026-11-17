import type { Partner } from "@/lib/api/types";
import { EXTERNAL_LINK_PROPS } from "@/lib/links";

/**
 * "Đối tác": partner logos entered in Admin. Renders nothing without at least one
 * visible row. Each logo links out in a new tab; grey until hovered or focused.
 */
export function PartnersSection({ id, partners }: { id: string; partners: Partner[] }) {
  if (partners.length === 0) return null;

  return (
    <section
      id={id}
      aria-labelledby="partners-title"
      className="flex flex-col items-center gap-4 bg-bg px-4 py-16 md:gap-6 md:px-10 md:py-[120px] xl:px-36"
    >
      <h2 id="partners-title" className="type-display-l text-center text-fg">
        Đối tác hệ sinh thái
      </h2>
      <p className="type-body-l max-w-[720px] text-center text-soft">
        Những tổ chức đồng hành cùng builder Đà Nẵng bằng công cụ, mentor và cơ hội.
      </p>
      <ul className="grid w-full max-w-[1152px] grid-cols-2 gap-4 md:mt-6 md:grid-cols-3 md:gap-6 lg:grid-cols-5">
        {partners.map((partner) => (
          <li key={partner.id}>
            <a
              href={partner.url}
              {...EXTERNAL_LINK_PROPS}
              className="group flex h-20 items-center justify-center rounded-md border border-line-subtle bg-graphite p-4 transition-colors hover:border-line md:h-[100px] md:p-5"
            >
              {/* Logos come from arbitrary hosts typed in Admin, so they cannot go through next/image. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={partner.logo_url}
                alt={partner.name}
                loading="lazy"
                decoding="async"
                className="max-h-full max-w-full object-contain opacity-80 grayscale transition duration-200 group-hover:opacity-100 group-hover:grayscale-0 group-focus-visible:opacity-100 group-focus-visible:grayscale-0"
              />
              <span className="sr-only"> (mở tab mới)</span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
