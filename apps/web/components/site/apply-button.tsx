"use client";

import { ButtonLink, type ButtonSize } from "@/components/ui/button";
import { ExternalLinkIcon } from "@/components/ui/icons";
import { useLocale } from "@/lib/i18n";
import { getCommonCopy } from "@/lib/i18n/common";
import { EXTERNAL_LINK_PROPS } from "@/lib/links";

/** Primary CTA. /apply redirects to the recruiting site; always a new tab. */
export function ApplyButton({
  label,
  fullLabel = false,
  size = "m",
  className,
}: {
  label?: string;
  fullLabel?: boolean;
  size?: ButtonSize;
  className?: string;
}) {
  const { locale } = useLocale();
  const copy = getCommonCopy(locale);
  const text = label ?? (fullLabel ? copy.applyFull : copy.apply);
  return (
    <ButtonLink
      href="/apply"
      {...EXTERNAL_LINK_PROPS}
      variant="primary"
      size={size}
      className={className}
      icon={<ExternalLinkIcon size={size === "m" ? 18 : 16} />}
    >
      {text}
      <span className="sr-only"> {copy.newTabSr}</span>
    </ButtonLink>
  );
}
