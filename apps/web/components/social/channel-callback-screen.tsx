"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { SocialChannelChip } from "@/components/social/social-badges";
import { SocialLink, useSocialHref } from "@/components/social/social-link";
import { SocialPageHeader, useSocialQueryParam } from "@/components/social/social-page-parts";
import { useSocialWorkspace } from "@/components/social/social-workspace-context";
import { buttonClass } from "@/components/ui/button";
import { AlertCircleIcon, CheckCircleIcon } from "@/components/ui/icons";
import { SOCIAL_CHANNEL_ORDER, SOCIAL_CHANNELS_META } from "@/lib/social/nav";
import type { SocialChannelKey } from "@/lib/social/types";

function extractChannelKey(pathname: string): SocialChannelKey | null {
  const match = pathname.match(/\/channels\/([^/]+)\/callback\/?$/i);
  if (!match?.[1]) return null;
  try {
    const decoded = decodeURIComponent(match[1]).toLowerCase();
    return SOCIAL_CHANNEL_ORDER.includes(decoded as SocialChannelKey)
      ? (decoded as SocialChannelKey)
      : null;
  } catch {
    return null;
  }
}

type CallbackPhase = "idle" | "submitting" | "success" | "error";

export function SocialChannelCallbackScreen() {
  const pathname = usePathname();
  const router = useRouter();
  const toSocial = useSocialHref();
  const { canApprove, completeChannelOAuth, showToast } = useSocialWorkspace();

  const channelKey = extractChannelKey(pathname);
  const code = useSocialQueryParam("code");
  const state = useSocialQueryParam("state");
  const oauthError = useSocialQueryParam("error");
  const oauthErrorDescription = useSocialQueryParam("error_description");

  const [phase, setPhase] = useState<CallbackPhase>("idle");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const postedKeyRef = useRef<string | null>(null);

  const channelsHref = toSocial("/social/channels");
  const channelMeta = channelKey ? SOCIAL_CHANNELS_META[channelKey] : null;

  // Determine immediate validation error before issuing any POST.
  const immediateError: string | null = !channelKey
    ? "Đường dẫn kênh OAuth không hợp lệ."
    : oauthError
      ? oauthErrorDescription?.trim()
        ? `Nền tảng từ chối cấp quyền OAuth (${oauthError}): ${oauthErrorDescription.trim().slice(0, 240)}`
        : `Nền tảng từ chối cấp quyền OAuth (${oauthError}). Vui lòng thử kết nối lại.`
      : !code?.trim() || !state?.trim()
        ? "Thiếu mã xác thực (code) hoặc trạng thái phiên (state) từ nền tảng OAuth. Vui lòng bắt đầu kết nối lại."
        : !canApprove
          ? "Chỉ Chủ nhiệm, Phó Chủ nhiệm hoặc Trưởng ban Media mới được hoàn tất kết nối kênh."
          : null;

  useEffect(() => {
    if (immediateError || !channelKey || !code?.trim() || !state?.trim()) return;
    const dedupeKey = `${channelKey}:${code}:${state}`;
    if (postedKeyRef.current === dedupeKey) return;
    postedKeyRef.current = dedupeKey;

    let cancelled = false;
    let redirectTimer: ReturnType<typeof setTimeout> | null = null;

    const run = async () => {
      setPhase("submitting");
      setErrorMessage(null);
      try {
        await completeChannelOAuth(channelKey, { code: code.trim(), state: state.trim() });
        if (cancelled) return;
        setPhase("success");
        const label = SOCIAL_CHANNELS_META[channelKey].fullLabel;
        showToast(`Đã kết nối OAuth cho ${label}. Các bài bị lỗi trên kênh này đã được khôi phục về Đã lên lịch.`);
        redirectTimer = setTimeout(() => {
          router.replace(channelsHref);
        }, 1600);
      } catch (err) {
        if (cancelled) return;
        setPhase("error");
        setErrorMessage(err instanceof Error ? err.message : "Không thể hoàn tất xác thực OAuth. Vui lòng thử lại.");
      }
    };

    void run();

    return () => {
      cancelled = true;
      if (redirectTimer) clearTimeout(redirectTimer);
    };
  }, [immediateError, channelKey, code, state, completeChannelOAuth, showToast, router, channelsHref]);

  const displayError = immediateError ?? (phase === "error" ? errorMessage : null);

  return (
    <>
      <SocialPageHeader
        breadcrumbs={[
          { label: "Kết nối kênh", href: "/social/channels" },
          { label: "Xác thực OAuth" },
        ]}
        title="Xác thực OAuth kênh"
        subtitle="Hoàn tất trao đổi mã xác thực và lưu token mã hoá tại máy chủ DSUC"
      />

      <div className="flex min-h-[360px] flex-col items-center justify-center rounded-lg border border-line-subtle bg-surface p-6 text-center">
        {displayError ? (
          <div
            role="alert"
            className="flex w-full max-w-[480px] flex-col items-center gap-3 rounded-lg border border-danger/50 bg-[var(--danger-bg)] px-6 py-8"
          >
            <AlertCircleIcon size={28} className="text-danger" />
            {channelKey && <SocialChannelChip channel={channelKey} />}
            <h2 className="type-h4 text-fg">Không thể kết nối OAuth</h2>
            <p className="type-body-s text-soft">{displayError}</p>
            <SocialLink href="/social/channels" className={buttonClass("secondary", "s", "mt-2")}>
              Quay lại Kết nối kênh
            </SocialLink>
          </div>
        ) : phase === "success" ? (
          <div
            role="status"
            className="flex w-full max-w-[480px] flex-col items-center gap-3 rounded-lg border border-success/50 bg-[var(--success-bg)] px-6 py-8"
          >
            <CheckCircleIcon size={28} className="text-success" />
            {channelKey && <SocialChannelChip channel={channelKey} />}
            <h2 className="type-h4 text-fg">
              Đã kết nối OAuth cho {channelMeta?.fullLabel ?? "kênh"}
            </h2>
            <p className="type-body-s text-soft">
              Token đã được mã hoá và lưu an toàn tại máy chủ. Mọi bài đăng đang ở trạng thái Lỗi trên kênh này đã được khôi phục về Đã lên lịch. Đang chuyển về trang Kết nối kênh...
            </p>
            <SocialLink href="/social/channels" className={buttonClass("primary", "s", "mt-2")}>
              Về trang Kết nối kênh
            </SocialLink>
          </div>
        ) : (
          <div
            aria-busy="true"
            className="flex w-full max-w-[460px] flex-col items-center gap-3 rounded-lg border border-line-subtle bg-bg/60 px-6 py-8"
          >
            {channelKey && <SocialChannelChip channel={channelKey} />}
            <div className="size-7 animate-spin rounded-full border-2 border-accent border-t-transparent" />
            <h2 className="type-h4 text-fg">
              Đang xác thực {channelMeta?.fullLabel ?? "kênh"}...
            </h2>
            <p className="type-body-s text-soft">
              Hệ thống đang đổi mã xác thực OAuth với nền tảng và lưu token mã hoá. Vui lòng không đóng trang này.
            </p>
          </div>
        )}
      </div>
    </>
  );
}
