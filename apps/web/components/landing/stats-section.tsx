import Image from "next/image";
import type { CSSProperties } from "react";
import type { SiteStat } from "@/lib/api/types";

/**
 * "Tác động": the stats the board entered in Admin. Renders nothing without at least
 * one visible row. One row of cells on desktop, a two-column grid on mobile.
 */
export function StatsSection({ id, stats }: { id: string; stats: SiteStat[] }) {
  if (stats.length === 0) return null;

  return (
    <section
      id={id}
      aria-labelledby="impact-title"
      className="relative flex flex-col items-center gap-6 overflow-clip px-4 pt-20 pb-16 md:gap-0 md:px-10 md:pt-[120px] md:pb-40"
      style={{ backgroundImage: "var(--gradient-impact)" }}
    >
      <h2 id="impact-title" className="type-display-l text-center text-fg">
        Dựng bởi builder
      </h2>
      <p className="type-body-l max-w-[760px] text-center text-soft md:mt-5">
        Từ buổi meetup đầu tiên ở giảng đường đến các giải hackathon khu vực, CLB lớn lên nhờ những sản phẩm đã ship
        và những người chịu chia sẻ.
      </p>

      {/* Decorative outline of Viet Nam with Hoàng Sa and Trường Sa; the yellow dot is Đà Nẵng. */}
      <div aria-hidden="true" className="relative aspect-[512/560] w-full max-w-[358px] md:mt-20 md:max-w-[512px]">
        <Image src="/images/map-vietnam.svg" alt="" fill unoptimized className="object-contain" />
        <span className="type-micro absolute top-[43.4%] left-[42%] -translate-y-1/2 whitespace-nowrap text-accent">
          Đà Nẵng
        </span>
      </div>

      <dl
        className="grid w-full max-w-[1200px] grid-cols-2 gap-x-4 gap-y-8 md:mt-[60px] md:grid-cols-[repeat(var(--cols),minmax(0,1fr))]"
        style={{ "--cols": stats.length } as CSSProperties}
      >
        {stats.map((stat) => (
          <div key={stat.id} className="flex flex-col items-center gap-2 text-center text-fg md:gap-3">
            <dt className="type-micro order-2">{stat.label_vi}</dt>
            <dd className="type-stat order-1 max-w-full break-words">{stat.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
