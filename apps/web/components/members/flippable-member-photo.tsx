"use client";

import { useEffect, useState } from "react";
import { Avatar } from "@/components/ui/avatar";

const DEFAULT_FLIP_INTERVAL_MS = 10_000;

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export type FlippableMemberPhotoProps = {
  name: string;
  avatarUrl?: string | null;
  nftAvatarUrl?: string | null;
  nftMint?: string | null;
  className?: string;
  initialsClassName?: string;
  badgeLabel?: string;
  /** External hover state (e.g. from a parent card with a full-card link overlay). */
  hovered?: boolean;
  /** Auto-flip interval in milliseconds (defaults to 10s). */
  intervalMs?: number;
};

/**
 * Square member portrait that smoothly flips in 3D between the normal avatar and the
 * member's NFT avatar every 10 seconds and immediately on hover. Falls back cleanly to a
 * static portrait (or initials) when no valid NFT avatar is configured.
 */
export function FlippableMemberPhoto({
  name,
  avatarUrl,
  nftAvatarUrl,
  nftMint,
  className = "",
  initialsClassName = "",
  badgeLabel = "NFT",
  hovered = false,
  intervalMs = DEFAULT_FLIP_INTERVAL_MS,
}: FlippableMemberPhotoProps) {
  const [avatarFailedSrc, setAvatarFailedSrc] = useState<string | null>(null);
  const [nftFailedSrc, setNftFailedSrc] = useState<string | null>(null);
  const [autoShowingNft, setAutoShowingNft] = useState(false);
  const [selfHovered, setSelfHovered] = useState(false);

  const cleanAvatarUrl = avatarUrl?.trim() || null;
  const cleanNftUrl = nftAvatarUrl?.trim() || null;
  const showAvatarPhoto = Boolean(cleanAvatarUrl && avatarFailedSrc !== cleanAvatarUrl);
  const canFlip = Boolean(cleanNftUrl && nftFailedSrc !== cleanNftUrl);
  const effectiveHovered = hovered || selfHovered;

  useEffect(() => {
    if (!canFlip || effectiveHovered || prefersReducedMotion()) return;
    const timer = setInterval(() => {
      setAutoShowingNft((current) => !current);
    }, intervalMs);
    return () => clearInterval(timer);
  }, [canFlip, effectiveHovered, intervalMs]);

  const frontFace =
    showAvatarPhoto && cleanAvatarUrl ? (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={cleanAvatarUrl}
        alt=""
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setAvatarFailedSrc(cleanAvatarUrl)}
        className="h-full w-full object-cover"
      />
    ) : (
      <Avatar name={name} src={null} size={96} className={initialsClassName} />
    );

  if (!canFlip || !cleanNftUrl) {
    return (
      <div
        data-flippable="false"
        data-face="avatar"
        className={`flex h-full w-full items-center justify-center overflow-hidden ${className}`}
      >
        {frontFace}
      </div>
    );
  }

  const showingNft = effectiveHovered ? !autoShowingNft : autoShowingNft;

  return (
    <div
      data-flippable="true"
      data-face={showingNft ? "nft" : "avatar"}
      data-nft-mint={nftMint ?? undefined}
      onMouseEnter={() => setSelfHovered(true)}
      onMouseLeave={() => setSelfHovered(false)}
      className={`relative h-full w-full ${className}`}
      style={{ perspective: "900px" }}
    >
      <div
        data-flip-inner="true"
        className="relative h-full w-full transition-transform duration-700 ease-in-out motion-reduce:transition-none"
        style={{
          transformStyle: "preserve-3d",
          transform: showingNft ? "rotateY(180deg)" : "rotateY(0deg)",
        }}
      >
        <div
          data-face-layer="avatar"
          className="absolute inset-0 flex items-center justify-center overflow-hidden"
          style={{ backfaceVisibility: "hidden", WebkitBackfaceVisibility: "hidden" }}
        >
          {frontFace}
        </div>
        <div
          data-face-layer="nft"
          className="absolute inset-0 flex items-center justify-center overflow-hidden"
          style={{
            backfaceVisibility: "hidden",
            WebkitBackfaceVisibility: "hidden",
            transform: "rotateY(180deg)",
          }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={cleanNftUrl}
            alt=""
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={() => setNftFailedSrc(cleanNftUrl)}
            className="h-full w-full object-cover"
          />
          <span
            aria-hidden="true"
            className="type-micro pointer-events-none absolute right-2 bottom-2 rounded-sm border border-line bg-bg/75 px-2 py-0.5 text-fg backdrop-blur-sm"
          >
            {badgeLabel}
          </span>
        </div>
      </div>
    </div>
  );
}
