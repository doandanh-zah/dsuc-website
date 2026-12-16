import { CodeIcon } from "@/components/ui/icons";
import { initials } from "@/lib/members/labels";

/**
 * Project image, or a deliberate placeholder when there is none: the DSUC gradient
 * (--gradient-project-cover) with the project's initials, or a code icon if the title is empty.
 * `size` picks the type scale: "card" (180px covers), "thumb" (editor rows, drawer preview).
 */
export function ProjectCover({
  src,
  title,
  size = "card",
  className = "",
}: {
  src: string | null;
  title: string;
  size?: "card" | "thumb";
  className?: string;
}) {
  const letters = title.trim() ? initials(title) : null;
  return (
    <div aria-hidden="true" className={`relative overflow-hidden ${className}`}>
      {src ? (
        // Project images live on the image host (any URL), so a plain lazy <img>.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" loading="lazy" decoding="async" className="absolute inset-0 size-full object-cover" />
      ) : (
        <div className="absolute inset-0 flex items-center justify-center" style={{ background: "var(--gradient-project-cover)" }}>
          {size === "card" && <span className="dot-grid opacity-60" />}
          {letters ? (
            <span
              className={`relative font-display font-bold text-fg uppercase drop-shadow-[0_2px_12px_rgba(1,29,228,0.6)] ${
                size === "card" ? "text-[48px] leading-none" : "text-[18px] leading-none"
              }`}
            >
              {letters}
            </span>
          ) : (
            <CodeIcon size={size === "card" ? 40 : 20} className="relative text-fg" />
          )}
        </div>
      )}
    </div>
  );
}
