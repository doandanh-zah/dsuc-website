import { ButtonLink, type ButtonSize } from "@/components/ui/button";
import { ExternalLinkIcon } from "@/components/ui/icons";
import { EXTERNAL_LINK_PROPS } from "@/lib/links";

/** Primary CTA. /apply redirects to the recruiting site; always a new tab. */
export function ApplyButton({
  label = "Ứng tuyển",
  size = "m",
  className,
}: {
  label?: string;
  size?: ButtonSize;
  className?: string;
}) {
  return (
    <ButtonLink
      href="/apply"
      {...EXTERNAL_LINK_PROPS}
      variant="primary"
      size={size}
      className={className}
      icon={<ExternalLinkIcon size={size === "m" ? 18 : 16} />}
    >
      {label}
      <span className="sr-only"> (mở tab mới)</span>
    </ButtonLink>
  );
}
