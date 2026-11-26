"use client";

import { useMemo, useState, type FormEvent } from "react";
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
import { FilterChip } from "@/components/ui/chip";
import { Field } from "@/components/ui/field";
import { AlertCircleIcon, CheckCircleIcon, InfoIcon, SparkleIcon } from "@/components/ui/icons";
import { SelectField } from "@/components/ui/select-field";
import { Sheet } from "@/components/ui/sheet";
import { TextareaField } from "@/components/ui/textarea-field";
import { Toggle } from "@/components/ui/toggle";
import { API_MOCK } from "@/lib/env";
import {
  LANGUAGE_OPTIONS,
  LLM_MODEL_OPTIONS,
  SOCIAL_CHANNEL_ORDER,
  SOCIAL_CHANNELS_META,
  TONE_OPTIONS,
  WEEKDAYS,
} from "@/lib/social/nav";
import type {
  SocialAgent,
  SocialAgentConfigPatch,
  SocialAgentId,
  SocialChannelKey,
  SocialPublisherRunReport,
  SocialPublisherSkippedReason,
} from "@/lib/social/types";

const WINDOW_TIMES = ["06:00", "07:00", "08:00", "09:00", "12:00", "18:00", "21:00", "22:00", "22:30", "23:00"];

function publisherSkipMessage(reason: Exclude<SocialPublisherSkippedReason, null>): string {
  switch (reason) {
    case "emergency_paused":
      return "Bỏ qua: Đang bật tạm dừng khẩn cấp cả 3 agent.";
    case "agent_disabled":
      return "Bỏ qua: Agent Đăng bài đang tắt. Bật lại agent hoặc chọn 'Bỏ qua khung giờ' để chạy thủ công.";
    case "outside_window":
      return "Bỏ qua: Thời điểm hiện tại nằm ngoài khung giờ hoạt động của agent.";
    case "locked":
      return "Bỏ qua: Một lượt đăng bài khác đang được xử lý. Thử lại sau vài giây.";
  }
}

/** Figma 79:1119 (Agents Desktop) + 80:5382 (Emergency Pause Confirm Dialog) + responsive mobile. */
export function SocialAgentsScreen() {
  const {
    workspace,
    loading,
    error,
    unavailable,
    canApprove,
    refresh,
    updateAgent,
    emergencyPause,
    resumeAllAgents,
    runPublisher,
  } = useSocialWorkspace();

  const [selectedId, setSelectedId] = useState<SocialAgentId>("publisher");
  const [showAllLogs, setShowAllLogs] = useState(false);

  // Emergency pause / resume dialogs (Figma 80:5382)
  const qDialog = useSocialQueryParam("dialog");
  const [pauseDialogOverride, setPauseDialogOverride] = useState<boolean | null>(null);
  const pauseDialogOpen = pauseDialogOverride ?? (API_MOCK && qDialog === "emergency-pause");
  const setPauseDialogOpen = setPauseDialogOverride;

  const [pauseReasonOverride, setPauseReasonOverride] = useState<string | null>(null);
  const pauseReason =
    pauseReasonOverride ?? (API_MOCK && qDialog === "emergency-pause" ? "Caption bài hackathon ghi sai tên đội" : "");
  const setPauseReason = setPauseReasonOverride;

  const [pauseError, setPauseError] = useState<string | null>(null);
  const [resumeDialogOpen, setResumeDialogOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const selectedAgent = useMemo<SocialAgent | null>(
    () => workspace?.agents.find((a) => a.id === selectedId) ?? workspace?.agents[0] ?? null,
    [workspace, selectedId],
  );

  const channelStatusMap = useMemo(
    () => new Map((workspace?.channels ?? []).map((c) => [c.key, c.status])),
    [workspace],
  );

  const handleConfirmEmergencyPause = async (e: FormEvent) => {
    e.preventDefault();
    if (!pauseReason.trim()) {
      setPauseError("Vui lòng nhập lý do để ghi vào nhật ký.");
      return;
    }
    setSaving(true);
    setPauseError(null);
    try {
      await emergencyPause(pauseReason.trim());
      setPauseReason("");
      setPauseDialogOpen(false);
    } catch (err) {
      setPauseError(err instanceof Error ? err.message : "Không thể tạm dừng agent.");
    } finally {
      setSaving(false);
    }
  };

  const handleResumeAll = async (catchUp: boolean) => {
    setSaving(true);
    try {
      await resumeAllAgents(catchUp);
      setResumeDialogOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const upcoming24hCount = useMemo(() => {
    if (!workspace) return 0;
    const [y, m, d] = workspace.reference_date.split("-").map(Number);
    const tomorrow = new Date(Date.UTC(y || 2026, (m || 11) - 1, (d || 17) + 1)).toISOString().slice(0, 10);
    return workspace.posts.filter((p) => p.status === "scheduled" && p.scheduled_date >= workspace.reference_date && p.scheduled_date <= tomorrow).length;
  }, [workspace]);

  const allPaused = workspace?.emergency_paused || (workspace?.agents.every((a) => a.status === "paused") ?? false);

  return (
    <>
      <SocialPageHeader
        breadcrumbs={[{ label: "Agents" }]}
        title="Agents"
        subtitle="3 agent · chỉ Chủ nhiệm, Phó CN, Trưởng ban Media được sửa cấu hình"
        actions={
          allPaused ? (
            <Button
              variant="primary"
              size="m"
              disabled={!canApprove || saving}
              onClick={() => setResumeDialogOpen(true)}
            >
              Bật lại tất cả agent
            </Button>
          ) : (
            <Button
              variant="danger"
              size="m"
              disabled={!canApprove || saving}
              onClick={() => setPauseDialogOpen(true)}
            >
              Tạm dừng khẩn cấp
            </Button>
          )
        }
      />

      {unavailable ? (
        <SocialApiUnavailableState onRetry={() => void refresh("agents")} />
      ) : error ? (
        <SocialErrorState
          title="Không tải được cấu hình Agents"
          message={error.message}
          onRetry={() => void refresh("agents")}
        />
      ) : loading || !workspace || !selectedAgent ? (
        <SocialOverviewSkeleton />
      ) : (
        <>
          {workspace.emergency_paused && (
            <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-danger/50 bg-[var(--danger-bg)] px-5 py-4">
              <div className="flex items-start gap-3">
                <AlertCircleIcon size={18} className="mt-0.5 shrink-0 text-danger" />
                <div>
                  <p className="type-label-s font-medium text-fg">Đang tạm dừng khẩn cấp cả 3 agent</p>
                  <p className="type-body-s text-soft">
                    Lý do: {workspace.emergency_pause_reason ?? "Đã kích hoạt tạm dừng khẩn cấp."}
                  </p>
                </div>
              </div>
              {canApprove && (
                <Button variant="secondary" size="s" onClick={() => setResumeDialogOpen(true)}>
                  Bật lại
                </Button>
              )}
            </div>
          )}

          {!canApprove && (
            <SocialPermissionHint text="Bạn đang xem ở chế độ chỉ đọc. Chỉ Chủ nhiệm, Phó Chủ nhiệm và Trưởng ban Media được sửa cấu hình agent hoặc tạm dừng khẩn cấp." />
          )}

          <div className="grid grid-cols-1 gap-5 xl:grid-cols-[290px_1fr]">
            {/* LEFT: 3 Agent selector cards */}
            <div className="flex flex-col gap-3">
              {workspace.agents.map((agent) => {
                const active = agent.id === selectedAgent.id;
                return (
                  <button
                    key={agent.id}
                    type="button"
                    onClick={() => setSelectedId(agent.id)}
                    aria-pressed={active}
                    className={`flex flex-col gap-2 rounded-lg border p-4 text-left transition-colors ${
                      active
                        ? "border-line-strong bg-surface-selected"
                        : "border-line-subtle bg-surface hover:border-line"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="type-label-s inline-flex items-center gap-1.5 font-medium text-fg">
                        <SparkleIcon size={15} className="text-accent" />
                        {agent.name}
                      </span>
                      <SocialStatusBadge status={agent.status} />
                    </div>
                    <p className="type-body-s text-soft">{agent.description}</p>
                    <p className="type-body-s text-[12px] text-dim">{agent.summary_line}</p>
                  </button>
                );
              })}

              <p className="type-body-s mt-1 text-dim">
                Tạm dừng khẩn cấp: dừng ngay cả 3 agent, không đăng thêm bài nào. Bài giữ nguyên trạng thái; khi bật lại, agent hỏi có đăng bù các bài đã lỡ giờ không.
              </p>
            </div>

            {/* RIGHT: Agent config + Manual Publisher Run + Activity log */}
            <div className="flex min-w-0 flex-col gap-5">
              {selectedAgent.id === "publisher" && canApprove && (
                <ManualPublisherRunCard onRun={runPublisher} />
              )}

              <AgentConfigForm
                key={`${selectedAgent.id}-${selectedAgent.updated_at}-${selectedAgent.status}`}
                agent={selectedAgent}
                canApprove={canApprove}
                channelStatusMap={channelStatusMap}
                onSave={(patch) => updateAgent(selectedAgent.id, patch)}
              />

              {/* Nhật ký hoạt động */}
              <section className="rounded-lg border border-line-subtle bg-surface p-5">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <h2 className="type-h4 text-fg">Nhật ký hoạt động</h2>
                    <span className="type-micro text-dim">{selectedAgent.name}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowAllLogs((v) => !v)}
                    className="type-micro text-dim transition-colors hover:text-fg"
                  >
                    {showAllLogs ? "Thu gọn" : "Xem tất cả"}
                  </button>
                </div>

                <div className="divide-y divide-line-subtle">
                  {(showAllLogs ? selectedAgent.logs : selectedAgent.logs.slice(0, 5)).map((log) => (
                    <div key={log.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:gap-4">
                      <span className="type-micro w-[104px] shrink-0 text-dim">{log.at}</span>
                      <p className="type-body-s min-w-0 flex-1 text-fg">{log.text}</p>
                      <SocialStatusBadge status={log.status} className="self-start sm:self-center" />
                    </div>
                  ))}
                </div>
              </section>
            </div>
          </div>
        </>
      )}

      {/* Figma 80:5382 — Emergency Pause Confirm Dialog */}
      <Sheet
        open={pauseDialogOpen}
        onClose={() => setPauseDialogOpen(false)}
        label="Tạm dừng tất cả agent"
        variant="confirm"
        bottomOnMobile
      >
        <form onSubmit={handleConfirmEmergencyPause} className="flex flex-col gap-4 p-6">
          <div className="flex items-center gap-2.5">
            <AlertCircleIcon size={20} className="shrink-0 text-danger" />
            <h2 className="type-h4 text-fg">Tạm dừng tất cả agent?</h2>
          </div>
          <p className="type-body-s text-soft">
            Agent Lên lịch, Đăng bài và Báo cáo dừng ngay. {upcoming24hCount} bài đã lên lịch trong 24 giờ tới sẽ không được đăng cho tới khi bật lại.
          </p>
          <Field
            label="Lý do (ghi vào nhật ký)"
            placeholder="Caption bài hackathon ghi sai tên đội"
            value={pauseReason}
            error={pauseError ?? undefined}
            onChange={(e) => {
              setPauseReason(e.target.value);
              if (pauseError) setPauseError(null);
            }}
            data-autofocus=""
          />
          <div className="flex items-center justify-end gap-2.5 pt-1">
            <Button variant="ghost" size="s" onClick={() => setPauseDialogOpen(false)}>
              Huỷ
            </Button>
            <Button type="submit" variant="danger" size="s" disabled={saving}>
              Tạm dừng ngay
            </Button>
          </div>
        </form>
      </Sheet>

      {/* Resume All Agents dialog */}
      <Sheet
        open={resumeDialogOpen}
        onClose={() => setResumeDialogOpen(false)}
        label="Bật lại tất cả agent"
        variant="confirm"
        bottomOnMobile
      >
        <div className="flex flex-col gap-4 p-6">
          <h2 className="type-h4 text-fg">Bật lại tất cả agent?</h2>
          <p className="type-body-s text-soft">
            Bạn có muốn agent Đăng bài tự đăng bù các bài đã lỡ khung giờ trong lúc tạm dừng không?
          </p>
          <div className="flex flex-wrap justify-end gap-2.5 pt-1">
            <Button variant="ghost" size="s" onClick={() => setResumeDialogOpen(false)}>
              Huỷ
            </Button>
            <Button variant="secondary" size="s" disabled={saving} onClick={() => void handleResumeAll(false)}>
              Chỉ đăng bài sắp tới
            </Button>
            <Button variant="primary" size="s" disabled={saving} onClick={() => void handleResumeAll(true)}>
              Bật & đăng bù
            </Button>
          </div>
        </div>
      </Sheet>
    </>
  );
}

function AgentConfigForm({
  agent,
  canApprove,
  channelStatusMap,
  onSave,
}: {
  agent: SocialAgent;
  canApprove: boolean;
  channelStatusMap: Map<SocialChannelKey, string>;
  onSave: (patch: SocialAgentConfigPatch) => Promise<void>;
}) {
  const [enabled, setEnabled] = useState(agent.enabled);
  const [channels, setChannels] = useState<SocialChannelKey[]>(agent.channels);
  const [llmModel, setLlmModel] = useState(agent.llm_model);
  const [tone, setTone] = useState(agent.tone);
  const [language, setLanguage] = useState(agent.language);
  const [rules, setRules] = useState(agent.rules);
  const [windowStart, setWindowStart] = useState(agent.window_start);
  const [windowEnd, setWindowEnd] = useState(agent.window_end);
  const [activeDays, setActiveDays] = useState<string[]>(agent.active_days);
  const [requireApproval, setRequireApproval] = useState(agent.require_approval);
  const [autoRetry, setAutoRetry] = useState(agent.auto_retry);
  const [notifyOnError, setNotifyOnError] = useState(agent.notify_on_error);
  const [autoShorten, setAutoShorten] = useState(agent.auto_shorten_caption);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const modelOptions = useMemo(() => {
    const base = [...LLM_MODEL_OPTIONS] as Array<{ value: string; label: string }>;
    if (llmModel && !base.some((o) => o.value === llmModel)) {
      base.unshift({ value: llmModel, label: `LLM API · ${llmModel}` });
    }
    return base;
  }, [llmModel]);

  const toneOptions = useMemo(() => {
    const base = [...TONE_OPTIONS] as Array<{ value: string; label: string }>;
    if (tone && !base.some((o) => o.value === tone)) {
      base.unshift({ value: tone, label: tone });
    }
    return base;
  }, [tone]);

  const languageOptions = useMemo(() => {
    const base = [...LANGUAGE_OPTIONS] as Array<{ value: string; label: string }>;
    if (language && !base.some((o) => o.value === language)) {
      base.unshift({ value: language, label: language });
    }
    return base;
  }, [language]);

  const resetForm = () => {
    setEnabled(agent.enabled);
    setChannels(agent.channels);
    setLlmModel(agent.llm_model);
    setTone(agent.tone);
    setLanguage(agent.language);
    setRules(agent.rules);
    setWindowStart(agent.window_start);
    setWindowEnd(agent.window_end);
    setActiveDays(agent.active_days);
    setRequireApproval(agent.require_approval);
    setAutoRetry(agent.auto_retry);
    setNotifyOnError(agent.notify_on_error);
    setAutoShorten(agent.auto_shorten_caption);
  };

  const toggleChannel = (ch: SocialChannelKey) => {
    if (!canApprove || channelStatusMap.get(ch) === "not_connected") return;
    setChannels((prev) => (prev.includes(ch) ? prev.filter((c) => c !== ch) : [...prev, ch]));
  };

  const toggleDay = (day: string) => {
    if (!canApprove) return;
    setActiveDays((prev) => (prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!canApprove) return;
    setSaveError(null);
    setSaving(true);
    try {
      await onSave({
        enabled,
        channels,
        llm_model: llmModel,
        tone,
        language,
        rules,
        window_start: windowStart,
        window_end: windowEnd,
        active_days: activeDays,
        require_approval: requireApproval,
        auto_retry: autoRetry,
        notify_on_error: notifyOnError,
        auto_shorten_caption: autoShorten,
      });
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Không thể lưu cấu hình agent.");
    } finally {
      setSaving(false);
    }
  };

  const handleToggleSingle = async () => {
    if (!canApprove) return;
    setSaveError(null);
    setSaving(true);
    try {
      await onSave({ enabled: !agent.enabled });
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Không thể cập nhật trạng thái agent.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-6 rounded-lg border border-line-subtle bg-surface p-5 md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line-subtle pb-4">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2.5">
            <h2 className="type-h4 text-fg">{agent.name}</h2>
            <SocialStatusBadge status={agent.status} />
          </div>
          <p className="type-body-s text-dim">
            Sửa lần cuối bởi {agent.updated_by} · {agent.updated_at}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Toggle checked={enabled} onChange={setEnabled} disabled={!canApprove} label={enabled ? "Bật" : "Tắt"} />
          <Button
            variant="secondary"
            size="s"
            disabled={!canApprove || saving}
            onClick={() => void handleToggleSingle()}
          >
            {agent.enabled ? "Tạm dừng agent này" : "Tiếp tục agent này"}
          </Button>
        </div>
      </div>

      <div className="flex flex-col gap-2.5">
        <h3 className="type-label-s font-medium text-fg">Kênh phụ trách</h3>
        <p className="type-body-s text-dim">Agent chỉ đăng lên kênh đã kết nối và được chọn ở đây.</p>
        <div className="flex flex-wrap gap-2">
          {SOCIAL_CHANNEL_ORDER.map((ch) => {
            const notConnected = channelStatusMap.get(ch) === "not_connected";
            return (
              <FilterChip
                key={ch}
                selected={channels.includes(ch)}
                disabled={!canApprove || notConnected}
                onClick={() => toggleChannel(ch)}
              >
                {SOCIAL_CHANNELS_META[ch].fullLabel}
              </FilterChip>
            );
          })}
        </div>
      </div>

      <div className="flex flex-col gap-3 border-t border-line-subtle pt-5">
        <h3 className="type-label-s font-medium text-fg">Giọng văn, mô hình LLM và quy tắc</h3>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <SelectField
            label="Mô hình LLM API"
            value={llmModel}
            disabled={!canApprove}
            onChange={(e) => setLlmModel(e.target.value)}
            options={modelOptions}
          />
          <SelectField
            label="Giọng văn"
            value={tone}
            disabled={!canApprove}
            onChange={(e) => setTone(e.target.value)}
            options={toneOptions}
          />
          <SelectField
            label="Ngôn ngữ"
            value={language}
            disabled={!canApprove}
            onChange={(e) => setLanguage(e.target.value)}
            options={languageOptions}
          />
        </div>

        <TextareaField
          label="Quy tắc"
          helper="Agent đọc quy tắc này trước mỗi lần đăng"
          value={rules}
          disabled={!canApprove}
          onChange={(e) => setRules(e.target.value)}
        />
      </div>

      <div className="flex flex-col gap-3 border-t border-line-subtle pt-5">
        <h3 className="type-label-s font-medium text-fg">Khung giờ đăng</h3>
        <p className="type-body-s text-dim">Ngoài khung này agent không đăng; lịch không nhận thả bài vào đây.</p>
        <div className="grid max-w-[360px] grid-cols-2 gap-3">
          <SelectField
            label="Từ"
            value={windowStart}
            disabled={!canApprove}
            onChange={(e) => setWindowStart(e.target.value)}
            options={WINDOW_TIMES.map((t) => ({ value: t, label: t }))}
          />
          <SelectField
            label="Đến"
            value={windowEnd}
            disabled={!canApprove}
            onChange={(e) => setWindowEnd(e.target.value)}
            options={WINDOW_TIMES.map((t) => ({ value: t, label: t }))}
          />
        </div>
        <div className="flex flex-wrap gap-2">
          {WEEKDAYS.map((day) => (
            <FilterChip
              key={day}
              selected={activeDays.includes(day)}
              disabled={!canApprove}
              onClick={() => toggleDay(day)}
            >
              {day}
            </FilterChip>
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-3 border-t border-line-subtle pt-5">
        <h3 className="type-label-s font-medium text-fg">An toàn</h3>
        <Toggle
          checked={requireApproval}
          onChange={setRequireApproval}
          disabled={!canApprove}
          label="Bắt buộc duyệt trước khi đăng"
        />
        <Toggle
          checked={autoRetry}
          onChange={setAutoRetry}
          disabled={!canApprove}
          label="Tự thử lại khi lỗi (tối đa 3 lần, cách 5 phút)"
        />
        <Toggle
          checked={notifyOnError}
          onChange={setNotifyOnError}
          disabled={!canApprove}
          label="Báo người duyệt khi đăng lỗi"
        />
        <Toggle
          checked={autoShorten}
          onChange={setAutoShorten}
          disabled={!canApprove}
          label="Cho phép tự rút gọn caption cho vừa giới hạn ký tự"
        />
      </div>

      {saveError && (
        <p role="alert" className="type-body-s rounded-md border border-danger/50 bg-[var(--danger-bg)] px-4 py-2.5 text-danger">
          {saveError}
        </p>
      )}

      <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-line-subtle pt-4">
        <Button variant="secondary" size="s" disabled={!canApprove || saving} onClick={resetForm}>
          Huỷ
        </Button>
        <Button type="submit" variant="primary" size="s" disabled={!canApprove || saving}>
          {saving ? "Đang lưu..." : "Lưu cấu hình"}
        </Button>
      </div>
    </form>
  );
}

function ManualPublisherRunCard({
  onRun,
}: {
  onRun: (options?: { force_outside_window?: boolean; limit?: number }) => Promise<SocialPublisherRunReport>;
}) {
  const [forceOutsideWindow, setForceOutsideWindow] = useState(true);
  const [limitInput, setLimitInput] = useState("10");
  const [running, setRunning] = useState(false);
  const [runError, setRunError] = useState<string | null>(null);
  const [report, setReport] = useState<SocialPublisherRunReport | null>(null);

  const handleRun = async (e: FormEvent) => {
    e.preventDefault();
    const parsedLimit = Number(limitInput);
    if (!Number.isInteger(parsedLimit) || parsedLimit < 1 || parsedLimit > 25) {
      setRunError("Số bài tối đa phải là số nguyên từ 1 đến 25.");
      return;
    }
    setRunning(true);
    setRunError(null);
    try {
      const nextReport = await onRun({
        force_outside_window: forceOutsideWindow,
        limit: parsedLimit,
      });
      setReport(nextReport);
    } catch (err) {
      setRunError(err instanceof Error ? err.message : "Không thể chạy bộ đăng bài thủ công.");
    } finally {
      setRunning(false);
    }
  };

  return (
    <section className="flex flex-col gap-4 rounded-lg border border-line-subtle bg-surface p-5 md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h2 className="type-h4 text-fg">Chạy đăng bài ngay</h2>
          <p className="type-body-s text-dim">
            Quét các bài ở trạng thái Đã lên lịch đã đến hạn và gửi trực tiếp lên các kênh đã xác thực OAuth.
          </p>
        </div>
      </div>

      <form onSubmit={handleRun} className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end">
        <label className="type-body-s flex cursor-pointer items-center gap-2.5 self-start py-2 text-fg sm:self-center">
          <input
            type="checkbox"
            checked={forceOutsideWindow}
            onChange={(e) => setForceOutsideWindow(e.target.checked)}
            disabled={running}
            className="size-4 rounded-sm border border-line accent-[var(--accent)]"
          />
          <span>Bỏ qua khung giờ (force_outside_window)</span>
        </label>

        <div className="w-[150px]">
          <Field
            label="Số bài tối đa (1–25)"
            type="number"
            min={1}
            max={25}
            step={1}
            value={limitInput}
            disabled={running}
            onChange={(e) => {
              setLimitInput(e.target.value);
              if (runError) setRunError(null);
            }}
          />
        </div>

        <Button type="submit" variant="primary" size="s" disabled={running} className="self-start sm:self-end">
          {running ? "Đang chạy đăng bài..." : "Chạy đăng bài ngay"}
        </Button>
      </form>

      {runError && (
        <p role="alert" className="type-body-s rounded-md border border-danger/50 bg-[var(--danger-bg)] px-4 py-2.5 text-danger">
          {runError}
        </p>
      )}

      {report && (
        <div className="flex flex-col gap-3 rounded-md border border-line-subtle bg-bg/60 p-4">
          {report.skipped_reason ? (
            <div role="status" className="flex items-start gap-2.5 text-soft">
              <InfoIcon size={16} className="mt-0.5 shrink-0 text-accent" />
              <p className="type-body-s text-fg">{publisherSkipMessage(report.skipped_reason)}</p>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-3">
                <span className="type-label-s inline-flex items-center gap-1.5 font-medium text-fg">
                  <CheckCircleIcon size={15} className="text-success" />
                  Đã xử lý: {report.processed}
                </span>
                <span className="type-body-s text-success">Thành công: {report.published}</span>
                <span className={`type-body-s ${report.failed > 0 ? "text-danger" : "text-dim"}`}>
                  Thất bại: {report.failed}
                </span>
              </div>
              <span className="type-micro text-dim">
                Kiểm tra lúc {new Date(report.checked_at).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
              </span>
            </div>
          )}

          {!report.skipped_reason && report.processed === 0 && (
            <p className="type-body-s text-dim">
              Không có bài nào ở trạng thái Đã lên lịch đến hạn đăng tại thời điểm này.
            </p>
          )}

          {report.results.length > 0 && (
            <div className="divide-y divide-line-subtle border-t border-line-subtle pt-1">
              {report.results.map((item) => (
                <div key={item.post_id} className="flex flex-col gap-1.5 py-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="type-label-s font-medium text-fg">{item.title}</span>
                    <SocialStatusBadge status={item.status} />
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {item.channels.map((ch) => (
                      <SocialChannelChip key={ch} channel={ch} />
                    ))}
                  </div>
                  {item.error_message && (
                    <p className="type-body-s text-danger">{item.error_message}</p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
