import { PhotoWall } from "@/components/landing/photo-wall";
import { ButtonLink } from "@/components/ui/button";
import { ExternalLinkIcon } from "@/components/ui/icons";
import { EXTERNAL_LINK_PROPS } from "@/lib/links";

/** Activities: the photo wall, one line of text and a link to all events on Luma. No event cards. */
export function Activities({ id }: { id: string }) {
  return (
    <section
      id={id}
      aria-labelledby="activities-title"
      className="flex flex-col items-center gap-6 bg-bg pb-16 md:gap-10 md:pb-[120px]"
    >
      <div className="relative w-full overflow-hidden" style={{ height: "calc(380px + 220 * var(--fluid))" }}>
        <div
          aria-hidden="true"
          className="halo top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2"
          style={{ width: "calc(380px + 720 * var(--fluid))", height: "calc(340px + 220 * var(--fluid))" }}
        />
        <PhotoWall />
        {/* Columns dim steadily away from the middle, the edges fade into the page, then a vignette on top. */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            backgroundImage:
              "linear-gradient(90deg, var(--bg) 0%, rgba(7, 9, 12, 0) 20%, rgba(7, 9, 12, 0) 80%, var(--bg) 100%), " +
              "linear-gradient(90deg, rgba(7, 9, 12, 0.75) 0%, rgba(7, 9, 12, 0) 50%, rgba(7, 9, 12, 0.75) 100%)",
          }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-1/2 h-[150%] w-[130%] -translate-x-1/2 -translate-y-1/2"
          style={{ backgroundImage: "var(--gradient-vignette)" }}
        />
        <h2
          id="activities-title"
          className="type-display-l absolute inset-x-0 top-[45%] -translate-y-1/2 text-center whitespace-nowrap text-fg [text-shadow:0_4px_40px_rgba(0,0,0,0.8),0_0_24px_rgba(61,85,255,0.6)]"
        >
          Hoạt động
        </h2>
      </div>

      <p className="type-body-m px-4 text-center text-soft">
        Meetup, workshop, hackathon và những buổi build xuyên đêm của DSUC.
      </p>

      <div className="flex w-full justify-center px-4">
        <ButtonLink
          href="/events"
          {...EXTERNAL_LINK_PROPS}
          variant="secondary"
          className="max-md:w-full max-md:justify-start"
          icon={<ExternalLinkIcon />}
        >
          <span className="max-md:hidden">Xem tất cả sự kiện trên Luma</span>
          <span className="md:hidden">Tất cả sự kiện trên Luma</span>
          <span className="sr-only"> (mở tab mới)</span>
        </ButtonLink>
      </div>
    </section>
  );
}
