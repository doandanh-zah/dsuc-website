"use client";

import { useState } from "react";
import { initials } from "@/lib/members/labels";

// Figma "Avatar" (5:308): round photo, or two initials on blue when there is none.
// Plain <img>: avatar URLs come from the image host and are not known at build time.

function avatarTextClass(size: number): string {
  if (size >= 64) return "font-display text-[32px] leading-[1.18] font-bold uppercase";
  if (size >= 40) return "font-brand text-[18px] leading-[1.3] font-semibold";
  return "type-label-s";
}

export function Avatar({
  name,
  src,
  size = 32,
  className = "",
}: {
  name: string | null | undefined;
  src?: string | null;
  /** Pixel size; 32 in the user chip, 96 on member cards. */
  size?: number;
  className?: string;
}) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const avatarUrl = src?.trim() || null;
  const showPhoto = Boolean(avatarUrl && failedSrc !== avatarUrl);
  return (
    <span
      aria-hidden="true"
      className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full border border-line bg-[var(--blue-muted)] text-[var(--role-member)] ${avatarTextClass(size)} ${className}`}
      style={{ width: size, height: size }}
    >
      {showPhoto && avatarUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={avatarUrl}
          alt=""
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setFailedSrc(avatarUrl)}
          className="size-full object-cover"
        />
      ) : (
        initials(name)
      )}
    </span>
  );
}
