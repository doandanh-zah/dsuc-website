"use client";

import { useState, type FormEvent } from "react";
import { SocialChannelChip, SocialStatusBadge } from "@/components/social/social-badges";
import {
  SocialApiUnavailableState,
  SocialErrorState,
  SocialOverviewSkeleton,
  SocialPageHeader,
  SocialPermissionHint,
  useSocialQueryParam,
} from "@/components/social/social-page-parts";
import { useSocialWorkspace } from "@/components/social/social-workspace-context";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { AlertCircleIcon, CloseIcon, LockIcon } from "@/components/ui/icons";
import { SelectField } from "@/components/ui/select-field";
import { Sheet } from "@/components/ui/sheet";
import { API_MOCK } from "@/lib/env";
import { SOCIAL_CHANNEL_ORDER, SOCIAL_CHANNELS_META } from "@/lib/social/nav";
import type { SocialChannel, SocialChannelKey } from "@/lib/social/types";

/** Figma 79:1444 (Channels Desktop) + 80:5265 (Channels Load Error) + responsive mobile. */
export function SocialChannelsScreen() {
  const {
    workspace,
    loading,
    error,
    unavailable,
    canApprove,
    refresh,
    connectChannel,
    disconnectChannel,
  } = useSocialWorkspace();

  const mockState = useSocialQueryParam("state");
  const [dismissedMockError, setDismissedMockError] = useState(false);
  const forceError = API_MOCK && mockState === "error" && !dismissedMockError;
  const [connectTarget, setConnectTarget] = useState<SocialChannelKey | null>(null);
  const [accountName, setAccountName] = useState("");
  const [disconnectTarget, setDisconnectTarget] = useState<SocialChannel | null>(null);
  const [busy, setBusy] = useState(false);

  const openConnect = (key: SocialChannelKey, existingName?: string | null) => {
    setConnectTarget(key);
    setAccountName(existingName ?? `@dsuc_${key}`);
  };

  const handleConfirmConnect = async (e: FormEvent) => {
    e.preventDefault();
    if (!connectTarget || !canApprove) return;
    setBusy(true);
    try {
      await connectChannel(connectTarget, accountName);
      setConnectTarget(null);
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDisconnect = async () => {
    if (!disconnectTarget || !canApprove) return;
    setBusy(true);
    try {
      await disconnectChannel(disconnectTarget.key);
      setDisconnectTarget(null);
    } finally {
      setBusy(false);
    }
  };

  const disconnectedChannel = workspace?.channels.find((c) => c.status === "disconnected") ?? null;

  return (
    <>
      <SocialPageHeader
        breadcrumbs={[{ label: "Kết nối kênh" }]}
        title="Kết nối kênh"
        subtitle="Tài khoản mạng xã hội của CLB mà agent được phép đăng"
        actions={
          !forceError && !error && !unavailable && (
            <Button
              variant="primary"
              size="m"
              disabled={!canApprove || busy}
              onClick={() => openConnect("tiktok", "@dsuc.dut")}
            >
              Kết nối kênh mới
            </Button>
          )
        }
      />

      {unavailable ? (
        <SocialApiUnavailableState onRetry={() => void refresh("channels")} />
      ) : forceError || error ? (
        <SocialErrorState
          title="Không tải được danh sách kênh"
          message={
            error?.message ??
            "Máy chủ không phản hồi (mã 503). Agent vẫn chạy theo lịch đã lưu; thử lại sau ít phút."
          }
          onRetry={() => {
            setDismissedMockError(true);
            void refresh("channels");
          }}
        />
      ) : loading || !workspace ? (
        <SocialOverviewSkeleton />
      ) : (
        <>
          {!canApprove && (
            <SocialPermissionHint text="Chỉ Chủ nhiệm, Phó Chủ nhiệm và Trưởng ban Media được kết nối, gia hạn hoặc ngắt kết nối kênh." />
          )}

          {/* Disconnected channel alert banner */}
          {disconnectedChannel && (
            <div
              role="alert"
              className="flex flex-col gap-3 rounded-lg border border-danger/50 bg-[var(--danger-bg)] px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex items-start gap-3">
                <AlertCircleIcon size={18} className="mt-0.5 shrink-0 text-danger" />
                <div>
                  <p className="type-label-s font-medium text-fg">
                    {disconnectedChannel.name} mất kết nối · 1 bài đang chờ
                  </p>
                  <p className="type-body-s text-soft">
                    Token bị thu hồi ngày {disconnectedChannel.revoked_date ?? "16/11"}. Kết nối lại để agent Đăng bài đăng tiếp “
                    {disconnectedChannel.pending_error_post_title ?? "Ra mắt Solana 101"}”.
                  </p>
                </div>
              </div>
              <Button
                variant="secondary"
                size="s"
                disabled={!canApprove || busy}
                onClick={() => openConnect(disconnectedChannel.key, disconnectedChannel.account_name)}
                className="shrink-0 self-start sm:self-center"
              >
                Kết nối lại
              </Button>
            </div>
          )}

          {/* Desktop table */}
          <div className="hidden overflow-x-auto rounded-lg border border-line-subtle bg-surface md:block">
            <table className="w-full min-w-[780px] border-collapse text-left">
              <thead>
                <tr className="border-b border-line-subtle bg-surface-hover/50">
                  <th className="type-micro px-5 py-3 text-dim">Kênh</th>
                  <th className="type-micro px-4 py-3 text-dim">Tài khoản</th>
                  <th className="type-micro px-4 py-3 text-dim">Trạng thái</th>
                  <th className="type-micro px-4 py-3 text-dim">Token</th>
                  <th className="type-micro px-4 py-3 text-dim">Đăng cuối</th>
                  <th className="type-micro px-5 py-3 text-right text-dim">
                    <span className="sr-only">Thao tác</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line-subtle">
                {workspace.channels.map((ch) => (
                  <tr key={ch.key} className="transition-colors hover:bg-surface-hover/40">
                    <td className="px-5 py-4">
                      <SocialChannelChip channel={ch.key} />
                    </td>
                    <td className="px-4 py-4">
                      <p className="type-label-s font-medium text-fg">{ch.account_name ?? "—"}</p>
                      <p className="type-body-s text-dim">{ch.account_subtitle}</p>
                    </td>
                    <td className="px-4 py-4">
                      <SocialStatusBadge status={ch.status} />
                    </td>
                    <td className="px-4 py-4">
                      <span
                        className={`type-body-s ${
                          ch.token_tone === "warning"
                            ? "text-[var(--warning)]"
                            : ch.token_tone === "danger"
                              ? "text-danger"
                              : "text-soft"
                        }`}
                      >
                        {ch.token_label}
                      </span>
                    </td>
                    <td className="type-body-s px-4 py-4 whitespace-nowrap text-soft">
                      {ch.last_posted_at ?? "—"}
                    </td>
                    <td className="px-5 py-4 text-right">
                      <div className="inline-flex items-center justify-end gap-2">
                        {ch.status === "expiring" && (
                          <Button
                            variant="secondary"
                            size="s"
                            disabled={!canApprove || busy}
                            onClick={() => openConnect(ch.key, ch.account_name)}
                          >
                            Gia hạn
                          </Button>
                        )}
                        {ch.status === "not_connected" && (
                          <Button
                            variant="secondary"
                            size="s"
                            disabled={!canApprove || busy}
                            onClick={() => openConnect(ch.key, "@dsuc.dut")}
                          >
                            Kết nối
                          </Button>
                        )}
                        {ch.status === "disconnected" && (
                          <Button
                            variant="secondary"
                            size="s"
                            disabled={!canApprove || busy}
                            onClick={() => openConnect(ch.key, ch.account_name)}
                          >
                            Kết nối lại
                          </Button>
                        )}
                        {(ch.status === "connected" || ch.status === "expiring") && (
                          <Button
                            variant="ghost"
                            size="s"
                            disabled={!canApprove || busy}
                            onClick={() => setDisconnectTarget(ch)}
                          >
                            Ngắt kết nối
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile cards */}
          <div className="flex flex-col gap-3 md:hidden">
            {workspace.channels.map((ch) => (
              <div key={ch.key} className="flex flex-col gap-3 rounded-lg border border-line-subtle bg-surface p-4">
                <div className="flex items-center justify-between gap-2">
                  <SocialChannelChip channel={ch.key} />
                  <SocialStatusBadge status={ch.status} />
                </div>
                <div>
                  <p className="type-label-s font-medium text-fg">{ch.account_name ?? "Chưa kết nối"}</p>
                  <p className="type-body-s text-dim">{ch.account_subtitle}</p>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line-subtle pt-2.5 text-dim">
                  <span
                    className={`type-body-s ${
                      ch.token_tone === "warning"
                        ? "text-[var(--warning)]"
                        : ch.token_tone === "danger"
                          ? "text-danger"
                          : "text-soft"
                    }`}
                  >
                    {ch.token_label}
                  </span>
                  <div className="flex items-center gap-2">
                    {ch.status === "expiring" && (
                      <Button variant="secondary" size="s" disabled={!canApprove || busy} onClick={() => openConnect(ch.key, ch.account_name)}>
                        Gia hạn
                      </Button>
                    )}
                    {ch.status === "not_connected" && (
                      <Button variant="secondary" size="s" disabled={!canApprove || busy} onClick={() => openConnect(ch.key, "@dsuc.dut")}>
                        Kết nối
                      </Button>
                    )}
                    {ch.status === "disconnected" && (
                      <Button variant="secondary" size="s" disabled={!canApprove || busy} onClick={() => openConnect(ch.key, ch.account_name)}>
                        Kết nối lại
                      </Button>
                    )}
                    {(ch.status === "connected" || ch.status === "expiring") && (
                      <Button variant="ghost" size="s" disabled={!canApprove || busy} onClick={() => setDisconnectTarget(ch)}>
                        Ngắt kết nối
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>

          <p className="type-body-s flex items-start gap-2 text-dim">
            <LockIcon size={15} className="mt-0.5 shrink-0" />
            <span>Token lưu mã hoá ở backend, không gửi ra trình duyệt. Ngắt kết nối cần xác nhận; bài đã lên lịch trên kênh đó chuyển về Nháp.</span>
          </p>
        </>
      )}

      {/* Connect / Reconnect / Renew Channel dialog */}
      <Sheet
        open={connectTarget !== null}
        onClose={() => setConnectTarget(null)}
        label="Kết nối kênh mạng xã hội"
        variant="confirm"
        bottomOnMobile
      >
        {connectTarget && (
          <form onSubmit={handleConfirmConnect} className="flex flex-col gap-4 p-6">
            <div className="flex items-center justify-between gap-2">
              <h2 className="type-h4 text-fg">Kết nối {SOCIAL_CHANNELS_META[connectTarget].label}</h2>
              <button
                type="button"
                aria-label="Đóng"
                onClick={() => setConnectTarget(null)}
                className="rounded-sm p-1 text-dim hover:text-fg"
              >
                <CloseIcon size={16} />
              </button>
            </div>
            <SelectField
              label="Kênh"
              value={connectTarget}
              onChange={(e) => setConnectTarget(e.target.value as SocialChannelKey)}
              options={SOCIAL_CHANNEL_ORDER.map((k) => ({ value: k, label: SOCIAL_CHANNELS_META[k].fullLabel }))}
            />
            <Field
              label="Tên tài khoản / Fanpage"
              value={accountName}
              onChange={(e) => setAccountName(e.target.value)}
              data-autofocus=""
            />
            <p className="type-body-s text-dim">
              Trong bản chạy thật, nút Xác nhận sẽ mở luồng OAuth từ máy chủ DSUC và lưu token mã hoá ở backend.
            </p>
            <div className="flex justify-end gap-2.5">
              <Button variant="ghost" size="s" onClick={() => setConnectTarget(null)}>
                Huỷ
              </Button>
              <Button type="submit" variant="primary" size="s" disabled={busy}>
                Xác nhận kết nối
              </Button>
            </div>
          </form>
        )}
      </Sheet>

      {/* Disconnect Confirm Dialog */}
      <Sheet
        open={disconnectTarget !== null}
        onClose={() => setDisconnectTarget(null)}
        label="Xác nhận ngắt kết nối kênh"
        variant="confirm"
        bottomOnMobile
      >
        {disconnectTarget && (
          <div className="flex flex-col gap-4 p-6">
            <div className="flex items-center gap-2.5">
              <AlertCircleIcon size={20} className="shrink-0 text-danger" />
              <h2 className="type-h4 text-fg">Ngắt kết nối {disconnectTarget.name}?</h2>
            </div>
            <p className="type-body-s text-soft">
              Agent Đăng bài sẽ ngừng đăng lên <strong className="text-fg">{disconnectTarget.account_name ?? disconnectTarget.name}</strong>. Mọi bài ở trạng thái “Đã lên lịch” trên kênh này sẽ tự động chuyển về Nháp.
            </p>
            <div className="flex justify-end gap-2.5">
              <Button variant="ghost" size="s" onClick={() => setDisconnectTarget(null)}>
                Huỷ
              </Button>
              <Button variant="danger" size="s" disabled={busy} onClick={() => void handleConfirmDisconnect()}>
                Ngắt kết nối
              </Button>
            </div>
          </div>
        )}
      </Sheet>
    </>
  );
}
