"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import { SocialLink } from "@/components/social/social-link";
import { Button } from "@/components/ui/button";
import { AlertCircleIcon, ChevronRightIcon, InfoIcon } from "@/components/ui/icons";
import { SOCIAL_UNAVAILABLE_MESSAGE, SOCIAL_UNAVAILABLE_TITLE } from "@/lib/social/client";

const emptySubscribe = () => () => {};
const browserSearch = () => (typeof window !== "undefined" ? window.location.search : "");
const serverSearch = () => "";

/** Hydration-safe read of a single browser query parameter without triggering setState in useEffect. */
export function useSocialQueryParam(name: string): string | null {
  const search = useSyncExternalStore(emptySubscribe, browserSearch, serverSearch);
  if (!search) return null;
  return new URLSearchParams(search).get(name);
}

const browserIsMobile = () => (typeof window !== "undefined" ? window.innerWidth < 768 : false);
const serverIsMobile = () => false;

export function useInitialMobileViewport(): boolean {
  return useSyncExternalStore(emptySubscribe, browserIsMobile, serverIsMobile);
}

export type BreadcrumbItem = {
  label: string;
  href?: string;
};

/** Shared page header matching DSUC Social Figma frames (breadcrumb, display H2, subtitle, actions). */
export function SocialPageHeader({
  breadcrumbs,
  title,
  subtitle,
  meta,
  actions,
}: {
  breadcrumbs: BreadcrumbItem[];
  title: string;
  subtitle?: string;
  meta?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2">
      <nav aria-label="Đường dẫn" className="type-micro hidden items-center gap-1.5 text-dim lg:flex">
        <span>DSUC Social</span>
        {breadcrumbs.map((crumb, idx) => (
          <span key={`${crumb.label}-${idx}`} className="inline-flex items-center gap-1.5">
            <ChevronRightIcon size={14} className="text-dim" />
            {crumb.href ? (
              <SocialLink href={crumb.href} className="text-dim transition-colors hover:text-fg">
                {crumb.label}
              </SocialLink>
            ) : (
              <span className="text-soft">{crumb.label}</span>
            )}
          </span>
        ))}
      </nav>

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <h1 className="type-h2 text-fg">{title}</h1>
          {meta && <div className="flex flex-wrap items-center gap-2.5">{meta}</div>}
          {subtitle && <p className="type-body-s text-soft">{subtitle}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2.5">{actions}</div>}
      </div>
    </div>
  );
}

/** Figma 80:4905 — Overview loading skeleton with aria-busy="true". */
export function SocialOverviewSkeleton() {
  return (
    <div aria-busy="true" className="flex flex-col gap-5">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div
            key={i}
            className="flex flex-col gap-3 rounded-lg border border-line-subtle bg-surface p-5"
          >
            <div className="flex items-center gap-3">
              <div className="size-10 animate-pulse rounded-full bg-skeleton" />
              <div className="flex flex-1 flex-col gap-2">
                <div className="h-3 w-24 animate-pulse rounded-sm bg-skeleton" />
                <div className="h-2.5 w-16 animate-pulse rounded-sm bg-skeleton" />
              </div>
            </div>
            <div className="h-2.5 w-full animate-pulse rounded-sm bg-skeleton" />
            <div className="h-2.5 w-2/3 animate-pulse rounded-sm bg-skeleton" />
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[1fr_340px]">
        <div className="flex flex-col gap-3 rounded-lg border border-line-subtle bg-surface p-5">
          <div className="h-6 w-48 animate-pulse rounded-sm bg-skeleton" />
          <div className="h-3 w-4/5 animate-pulse rounded-sm bg-skeleton" />
          <div className="h-3 w-2/3 animate-pulse rounded-sm bg-skeleton" />
          <div className="mt-2 flex flex-col gap-2.5">
            {Array.from({ length: 5 }).map((_, i) => (
              <div
                key={i}
                className="flex items-center gap-3 rounded-md border border-line-subtle p-3.5"
              >
                <div className="size-4 animate-pulse rounded-sm bg-skeleton" />
                <div className="h-3 flex-1 animate-pulse rounded-sm bg-skeleton" />
                <div className="h-3 w-24 animate-pulse rounded-sm bg-skeleton" />
                <div className="h-5 w-16 animate-pulse rounded-full bg-skeleton" />
              </div>
            ))}
          </div>
        </div>

        <div className="flex flex-col gap-3 rounded-lg border border-line-subtle bg-surface p-5">
          <div className="h-6 w-36 animate-pulse rounded-sm bg-skeleton" />
          <div className="h-3 w-full animate-pulse rounded-sm bg-skeleton" />
          <div className="mt-2 flex flex-col gap-2.5">
            {Array.from({ length: 4 }).map((_, i) => (
              <div
                key={i}
                className="flex items-center gap-3 rounded-md border border-line-subtle p-3.5"
              >
                <div className="size-4 animate-pulse rounded-sm bg-skeleton" />
                <div className="h-3 flex-1 animate-pulse rounded-sm bg-skeleton" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/** Figma 80:5265 — Error card with retry action. */
export function SocialErrorState({
  title,
  message,
  onRetry,
}: {
  title: string;
  message: string;
  onRetry: () => void;
}) {
  return (
    <div className="flex min-h-[420px] flex-col items-center justify-center rounded-lg border border-line-subtle bg-surface p-6 text-center">
      <div
        role="alert"
        className="flex w-full max-w-[420px] flex-col items-center gap-3 rounded-lg border border-danger/50 bg-[var(--danger-bg)] px-6 py-8"
      >
        <AlertCircleIcon size={28} className="text-danger" />
        <h2 className="type-h4 text-fg">{title}</h2>
        <p className="type-body-s text-soft">{message}</p>
        <Button variant="secondary" size="s" onClick={onRetry} className="mt-2">
          Thử lại
        </Button>
      </div>
    </div>
  );
}

/** Safe unavailable banner when real API (NEXT_PUBLIC_API_MOCK=0) returns 404 before Backend ships /social/*. */
export function SocialApiUnavailableState({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="flex min-h-[380px] flex-col items-center justify-center rounded-lg border border-line-subtle bg-surface p-6 text-center">
      <div className="flex w-full max-w-[480px] flex-col items-center gap-3 rounded-lg border border-line bg-bg/60 px-6 py-8">
        <InfoIcon size={26} className="text-accent" />
        <h2 className="type-h4 text-fg">{SOCIAL_UNAVAILABLE_TITLE}</h2>
        <p className="type-body-s text-soft">{SOCIAL_UNAVAILABLE_MESSAGE}</p>
        <Button variant="secondary" size="s" onClick={onRetry} className="mt-2">
          Kiểm tra lại
        </Button>
      </div>
    </div>
  );
}

/** Inline hint shown to non-approvers (Media member / corelead) next to approver-only actions. */
export function SocialPermissionHint({ text }: { text: string }) {
  return (
    <p className="type-body-s flex items-start gap-2 rounded-md border border-line-subtle bg-surface-hover/70 px-3 py-2 text-dim">
      <InfoIcon size={16} className="mt-0.5 shrink-0 text-soft" />
      <span>{text}</span>
    </p>
  );
}
