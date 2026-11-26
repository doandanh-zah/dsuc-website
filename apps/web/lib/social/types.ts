export type SocialChannelKey = "facebook" | "x" | "instagram" | "tiktok" | "linkedin" | "threads";

export type SocialPlanStatus = "draft" | "pending_review" | "approved" | "changes_requested";

export type SocialPostStatus = "draft" | "pending_review" | "scheduled" | "publishing" | "published" | "failed" | "changes_requested";

export type SocialSubmissionStatus = "received" | "processing" | "changes_requested" | "used";

export type SocialAgentStatus = "running" | "paused";

export type SocialChannelStatus = "connected" | "expiring" | "disconnected" | "not_connected";

export type SocialStatusKey =
  | SocialPlanStatus
  | SocialPostStatus
  | SocialSubmissionStatus
  | SocialAgentStatus
  | SocialChannelStatus;

export type SocialPersonRef = {
  id: string;
  name: string;
  initials: string;
  role_label?: string;
};

export type SocialPlanEvent = {
  id: string;
  kind: "created" | "submitted" | "approved" | "changes_requested" | "updated";
  actor_name: string;
  actor_role?: string;
  summary: string;
  at: string;
  note?: string | null;
};

export type SocialPlan = {
  id: string;
  title: string;
  goal: string;
  start_date: string; // YYYY-MM-DD
  end_date: string; // YYYY-MM-DD
  channels: SocialChannelKey[];
  owner: SocialPersonRef;
  members: SocialPersonRef[];
  event_url: string | null;
  status: SocialPlanStatus;
  created_at: string;
  submitted_at?: string | null;
  review_feedback?: {
    by_name: string;
    by_initials: string;
    by_role: string;
    at: string;
    note: string;
  } | null;
  approved_by?: {
    name: string;
    role: string;
    at: string;
  } | null;
  events: SocialPlanEvent[];
};

export type SocialPlanInput = {
  title: string;
  goal: string;
  start_date: string;
  end_date: string;
  channels: SocialChannelKey[];
  event_url?: string | null;
};

export type SocialMediaAsset = {
  id: string;
  name: string;
  kind: "image" | "video";
  dimensions?: string;
  duration?: string;
  size_label: string;
  url?: string | null;
  uploaded_by: string;
  uploaded_at: string;
  usage_count: number;
  usage_status: "unused" | "processing" | "used";
};

export type SocialAgentCheck = {
  id: string;
  status: "pass" | "warn";
  text: string;
};

export type SocialPostHistoryItem = {
  id: string;
  kind: "schedule" | "approve" | "agent" | "edit" | "upload" | "error" | "changes";
  text: string;
  at: string;
};

export type SocialPost = {
  id: string;
  title: string;
  plan_id: string | null;
  plan_title: string | null;
  channels: SocialChannelKey[];
  primary_channel: SocialChannelKey;
  status: SocialPostStatus;
  scheduled_date: string; // YYYY-MM-DD
  scheduled_time: string; // HH:mm
  auto_schedule: boolean;
  caption_shared: string;
  caption_overrides: Partial<Record<SocialChannelKey, string>>;
  media: SocialMediaAsset[];
  author: SocialPersonRef;
  media_by?: string | null;
  approved_by?: {
    name: string;
    role: string;
    at: string;
  } | null;
  submitted_at?: string | null;
  error_message?: string | null;
  recovered_message?: string | null;
  review_note?: string | null;
  agent_checks: SocialAgentCheck[];
  history: SocialPostHistoryItem[];
};

export type SocialPostInput = {
  title: string;
  plan_id: string | null;
  channels: SocialChannelKey[];
  scheduled_date: string;
  scheduled_time: string;
  auto_schedule: boolean;
  caption_shared: string;
  caption_overrides: Partial<Record<SocialChannelKey, string>>;
  media_ids: string[];
};

export type SocialSubmission = {
  id: string;
  title: string;
  summary: string;
  plan_id: string;
  plan_title: string;
  post_id: string | null;
  post_title: string | null;
  media_kind: "image" | "video" | "mixed";
  brief: string;
  needed_before: string;
  submitted_by: SocialPersonRef;
  submitted_at: string;
  status: SocialSubmissionStatus;
  feedback?: string | null;
  used_in_note?: string | null;
};

export type SocialSubmissionInput = {
  files: Array<{ name: string; kind: "image" | "video"; size_label: string; url?: string | null }>;
  plan_id: string;
  post_id: string | null;
  brief: string;
  needed_before: string;
};

export type SocialAgentId = "scheduler" | "publisher" | "reporter";

export type SocialAgentLog = {
  id: string;
  at: string;
  text: string;
  status: "published" | "failed" | "approved" | "paused" | "running";
};

export type SocialAgent = {
  id: SocialAgentId;
  name: string;
  description: string;
  summary_line: string;
  status: SocialAgentStatus;
  enabled: boolean;
  updated_by: string;
  updated_at: string;
  channels: SocialChannelKey[];
  llm_model: string;
  tone: string;
  language: string;
  rules: string;
  window_start: string; // HH:mm
  window_end: string; // HH:mm
  active_days: string[]; // ["T2", "T3", ...]
  require_approval: boolean;
  auto_retry: boolean;
  notify_on_error: boolean;
  auto_shorten_caption: boolean;
  logs: SocialAgentLog[];
};

export type SocialAgentConfigPatch = Partial<
  Pick<
    SocialAgent,
    | "enabled"
    | "channels"
    | "llm_model"
    | "tone"
    | "language"
    | "rules"
    | "window_start"
    | "window_end"
    | "active_days"
    | "require_approval"
    | "auto_retry"
    | "notify_on_error"
    | "auto_shorten_caption"
  >
>;

export type SocialChannel = {
  key: SocialChannelKey;
  name: string;
  account_name: string | null;
  account_subtitle: string;
  status: SocialChannelStatus;
  token_label: string;
  token_tone: "normal" | "warning" | "danger";
  last_posted_at: string | null;
  pending_error_post_title?: string | null;
  revoked_date?: string | null;
};

export type SocialApprovalHistoryItem = {
  id: string;
  kind: "plan" | "post";
  target_id: string;
  title: string;
  approved_by_name: string;
  approved_by_role: string;
  approved_at: string;
};

export type SocialActor = {
  name: string;
  initials: string;
  role_label: string;
};

export type SocialWorkspace = {
  reference_date: string; // YYYY-MM-DD (mock "today": 2026-11-17)
  reference_label: string;
  next_publish_label: string;
  emergency_paused: boolean;
  emergency_pause_reason: string | null;
  published_month_count: number;
  plans: SocialPlan[];
  posts: SocialPost[];
  submissions: SocialSubmission[];
  media: SocialMediaAsset[];
  agents: SocialAgent[];
  channels: SocialChannel[];
  approval_history: SocialApprovalHistoryItem[];
};

export type SocialDraftCaptionInput = {
  brief: string;
  title?: string | null;
  plan_id?: string | null;
  channels: SocialChannelKey[];
  existing_caption?: string | null;
};

export type SocialDraftCaptionResult = {
  caption_shared: string;
  caption_overrides: Partial<Record<SocialChannelKey, string>>;
  checks: SocialAgentCheck[];
  model: string;
};

export type SocialSuggestScheduleInput = {
  channels: SocialChannelKey[];
  plan_id?: string | null;
  preferred_date?: string | null;
  title?: string | null;
};

export type SocialSuggestScheduleResult = {
  scheduled_date: string;
  scheduled_time: string;
  rationale: string;
  source: "llm" | "deterministic";
  model: string | null;
};

export type SocialChannelOAuthStartResult = {
  channel: SocialChannelKey;
  authorize_url: string;
  state: string;
  expires_at: string;
};

export type SocialChannelOAuthCallbackInput = {
  code: string;
  state: string;
  account_name?: string | null;
};

export type SocialPublisherRunOptions = {
  force_outside_window?: boolean;
  limit?: number;
};

export type SocialPublisherSkippedReason =
  | "locked"
  | "emergency_paused"
  | "agent_disabled"
  | "outside_window"
  | null;

export type SocialPublisherRunItem = {
  post_id: string;
  title: string;
  status: "published" | "failed";
  channels: SocialChannelKey[];
  external_ids: Partial<Record<SocialChannelKey, string | null>>;
  error_message: string | null;
};

export type SocialPublisherRunReport = {
  skipped_reason: SocialPublisherSkippedReason;
  checked_at: string;
  processed: number;
  published: number;
  failed: number;
  results: SocialPublisherRunItem[];
};
