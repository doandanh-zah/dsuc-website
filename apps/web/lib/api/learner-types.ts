// Synced from contracts/openapi.yaml by scripts/sync-learner-contract.mjs.

export type AuthSession = { user: Me; isAdmin: boolean; };

export type Me = { id: string; privy_did: string; email: string | null; handle: string | null; display_name: string | null; avatar_url: string | null; nft_avatar_url?: string | null; nft_mint?: string | null; socials: SocialLinks | null; solana_address: string | null; role: Role; position: string | null; department: string | null; title: string | null; bio: string | null; skills: Array<string>; show_wallet: boolean; member_number: number | null; created_at: string; status?: "active" | "locked"; lock_reason?: string | null; };

export type SocialLinks = { x: string | null; github: string | null; telegram: string | null; website: string | null; };

export type Role = "community" | "member" | "mentor";

export type ErrorEnvelope = { error: Error; };

export type Error = { code: string; message: string; field?: string | null; };

export type MePatch = { display_name?: string | null; handle?: string | null; avatar_url?: string | null; nft_avatar_url?: string | null; nft_mint?: string | null; socials?: SocialLinks | null; department?: string | null; title?: string | null; bio?: string | null; skills?: Array<string>; show_wallet?: boolean; };

export type AdminNftResolveRequest = { input: string; };

export type AdminNftResolveResponse = { mint: string; name: string; image_url: string; collection: string | null; };

export type Badge = { id: string; name: string; description: string | null; icon_url: string | null; icon: "award" | "sparkle" | "users" | "code" | "star"; earned_at: string | null; };

export type LearningItem = { course: Course; progress: number; next_lesson: HomeLessonRef | null; last_activity_at: string; };

export type Course = { id: string; slug: string; title: string; track: string | null; cover_url: string | null; lesson_count: number; duration_minutes: number; level: "beginner" | "intermediate" | "advanced"; };

export type HomeLessonRef = { id: string; number: string; title: string; kind: "video" | "text"; duration_minutes: number | null; };

export type Certificate = { id: string; course_slug: string; course_title: string; issued_at: string; certificate_url: string | null; };

export type Project = { id: string; title: string; result: string | null; description: string | null; image_url: string | null; tags: Array<string>; repo_url: string | null; demo_url: string | null; sort_order: number; };

export type ProjectInput = { title: string; result?: string | null; description?: string | null; image_url?: string | null; tags: Array<string>; repo_url?: string | null; demo_url?: string | null; sort_order?: number; };

export type ProjectPatch = { title?: string; result?: string | null; description?: string | null; image_url?: string | null; tags?: Array<string>; repo_url?: string | null; demo_url?: string | null; sort_order?: number; };

export type MembersPage = { items: Array<MemberSummary>; next_cursor: string | null; total: number | null; };

export type MemberSummary = { id: string; handle: string; display_name: string | null; avatar_url: string | null; nft_avatar_url?: string | null; nft_mint?: string | null; role: "member" | "mentor"; position: string | null; department: string | null; member_number: number; socials: SocialLinks | null; skills: Array<string>; };

export type FeaturedMember = { id: string; handle: string; display_name: string | null; avatar_url: string | null; nft_avatar_url?: string | null; nft_mint?: string | null; role: "member" | "mentor"; position: string | null; department: string | null; member_number: number; socials: SocialLinks | null; };

export type MemberDetail = { id: string; handle: string; display_name: string | null; avatar_url: string | null; nft_avatar_url?: string | null; nft_mint?: string | null; role: "member" | "mentor"; position: string | null; department: string | null; member_number: number; socials: SocialLinks | null; skills: Array<string>; title: string | null; bio: string | null; show_wallet: boolean; solana_address: string | null; projects: Array<Project>; badges: Array<Badge>; };

export type Track = { key: string; title: string; description: string | null; };

export type CourseSummary = { id: string; slug: string; title: string; track: string | null; cover_url: string | null; lesson_count: number; duration_minutes: number; level: "beginner" | "intermediate" | "advanced"; track_key: string | null; description: string | null; visibility?: "public" | "member_only"; access_locked?: boolean; progress: number | null; };

export type CourseDetail = { id: string; slug: string; title: string; track: string | null; cover_url: string | null; lesson_count: number; duration_minutes: number; level: "beginner" | "intermediate" | "advanced"; track_key: string | null; description: string | null; visibility?: "public" | "member_only"; access_locked?: boolean; progress: number | null; mentor: { handle: string | null; display_name: string; } | null; track_position: { index: number; total: number; } | null; tags: Array<string>; prerequisites: Array<{ slug: string; title: string; completed: boolean; }>; certificate: { enabled?: boolean; requirement: string; earned_at: string | null; }; chapters: Array<Chapter>; };

export type Chapter = { id: string; number: number; title: string; status: "not_started" | "in_progress" | "completed" | "locked"; lock_reason: string | null; test_result: { score: number; total: number; passed: boolean; } | null; lessons: Array<LessonSummary>; };

export type LessonSummary = { id: string; number: string; title: string; kind: "video" | "reading" | "slide" | "quiz" | "test"; duration_minutes: number | null; question_count: number | null; completed: boolean; };

export type LessonDetail = { id: string; course_slug: string; course_title: string; number: string; title: string; kind: "video" | "reading" | "slide" | "quiz"; duration_minutes: number | null; chapter: { number: number; title: string; }; completed: boolean; prev: LessonRef | null; next: LessonRef | null; content: LessonContent; questions: Array<Question>; answers: Array<AnswerResult>; };

export type LessonRef = { id: string; number: string; title: string; kind: "video" | "reading" | "slide" | "quiz" | "test"; duration_minutes: number | null; };

export type LessonContent = VideoContent | ReadingContent | SlideContent | QuizContent;

export type VideoContent = { type: "video"; video_url: string; poster_url: string | null; summary: string | null; resources: Array<{ title: string; url: string; kind: "pdf" | "github" | "link"; }>; video_asset_id?: string | null; start_seconds?: number | null; end_seconds?: number | null; subtitles?: Array<SubtitleTrackSummary>; };

export type SubtitleTrackSummary = { lang: string; label: string; is_default: boolean; version: number; cue_count: number; updated_at: string; };

export type ReadingContent = { type: "reading"; markdown: string; files: Array<{ name: string; path: string | null; language: string; code: string; highlight: Array<Array<number>>; }>; media?: Array<ReadingMediaItem>; };

export type ReadingMediaItem = { id: string; title: string; video_url: string; poster_url: string | null; video_asset_id?: string | null; start_seconds?: number | null; end_seconds?: number | null; subtitles?: Array<SubtitleTrackSummary>; };

export type SlideContent = { type: "slide"; pages: Array<{ image_url: string; alt: string; }>; pdf_url: string | null; };

export type QuizContent = { type: "quiz"; intro: string | null; };

export type Question = ChoiceQuestion | MultiChoiceQuestion | TextQuestion | CodeQuestion;

export type ChoiceQuestion = { id: string; type: "choice"; prompt: string; options: Array<Option>; };

export type Option = { id: string; text: string; };

export type MultiChoiceQuestion = { id: string; type: "multi_choice"; prompt: string; options: Array<Option>; };

export type TextQuestion = { id: string; type: "text"; prompt: string; };

export type CodeQuestion = { id: string; type: "code"; prompt: string; playground_url: string | null; test_count: number | null; };

export type AnswerResult = { question_id: string; answer: string | Array<string>; correct: boolean; correct_answer: string | Array<string> | null; explanation: string | null; };

export type LessonAnswerInput = { question_id: string; answer: string | Array<string>; };

export type LessonCompletion = { completed: boolean; course_progress: number; };

export type TestInfo = { id: string; course_slug: string; course_title: string; chapter: { number: number; title: string; }; title: string; description: string | null; question_count: number; time_limit_minutes: number; pass_percent: number; max_attempts: number; attempts_used: number; cooldown_minutes: number; next_attempt_at: string | null; passed: boolean; is_final: boolean; open_attempt_id: string | null; last_result: TestResult | null; };

export type TestResult = { attempt_id: string; score: number; total: number; percent: number; passed: boolean; pass_percent: number; duration_seconds: number; attempt_number: number; max_attempts: number; attempts_left: number; next_attempt_at: string | null; submitted_at: string; auto_submitted: boolean; review: Array<ReviewItem>; unlocked: UnlockedChapter | null; };

export type ReviewItem = { question_id: string; number: number; prompt: string; correct: boolean; your_answer: string | Array<string> | null; correct_answer: string | Array<string> | null; explanation: string | null; lesson: { id: string; number: string; title: string; } | null; };

export type UnlockedChapter = { chapter_number: number; title: string; lesson_count: number; first_lesson: LessonRef | null; };

export type Attempt = { id: string; test_id: string; attempt_number: number; started_at: string; expires_at: string; questions: Array<TestQuestion>; answers: Record<string, string | Array<string>>; flagged: Array<string>; saved_at: string | null; };

export type TestQuestion = ChoiceQuestion | MultiChoiceQuestion | TextQuestion;

export type SavedAttempt = { saved_at: string; };

export type AttemptPatch = { answers?: Record<string, string | Array<string>>; flagged?: Array<string>; };

export type Exercise = { id: string; title: string; description: string; course_slug: string | null; course_title: string | null; chapter: { number: number; title: string; } | null; lesson: { id: string; title: string; } | null; question_id: string | null; cluster: "devnet"; program: { id: string; name: string; idl: Record<string, unknown>; }; files: Array<ExerciseFile>; entry: string; test_files: Array<string>; tests: Array<{ name: string; }>; hints: Array<string>; submission: { passed: number; total: number; submitted_at: string; } | null; };

export type ExerciseFile = { path: string; content: string; readonly: boolean; language: "typescript" | "rust" | "toml" | "json" | "markdown" | "text"; };

export type ExerciseSubmission = { accepted: boolean; passed: number; total: number; submitted_at: string; message: string | null; };

export type ExerciseSubmissionInput = { files: Record<string, string>; client_results?: Array<{ name: string; passed: boolean; }>; };

export type SiteStat = { id: string; value: string; label_vi: string; label_en: string; sort_order: number; visible: boolean; };

export type Partner = { id: string; name: string; logo_url: string; url: string; sort_order: number; visible: boolean; };

export type VerifiedCertificate = { id: string; course_slug: string; course_title: string; issued_at: string; certificate_url: string | null; holder_name: string; issuer: string; status: "valid" | "revoked"; revoked_at: string | null; };

export type Department = { key: string; name: string; lead_user_id: string | null; lead: AdminPerson | null; member_count: number; };

export type AdminPerson = { id: string; display_name: string | null; handle: string | null; email: string | null; avatar_url: string | null; };

export type OAuthProtectedResource = { resource: string; authorization_servers: Array<string>; scopes_supported?: Array<string>; bearer_methods_supported?: Array<string>; resource_name?: string; };

export type OAuthServerMetadata = { issuer: string; authorization_endpoint: string; token_endpoint: string; registration_endpoint: string; revocation_endpoint?: string; response_types_supported?: Array<string>; grant_types_supported?: Array<string>; code_challenge_methods_supported?: Array<string>; token_endpoint_auth_methods_supported?: Array<string>; scopes_supported?: Array<string>; };

export type OAuthClientRegistration = { client_name: string; redirect_uris: Array<string>; token_endpoint_auth_method?: "none"; grant_types?: Array<"authorization_code" | "refresh_token">; response_types?: Array<"code">; scope?: string; };

export type OAuthClient = { client_id: string; client_id_issued_at?: number; client_name: string; redirect_uris: Array<string>; token_endpoint_auth_method: "none"; grant_types?: Array<string>; response_types?: Array<string>; scope?: string; };

export type OAuthError = { error: string; error_description?: string; };

export type OAuthTokenRequest = { grant_type: "authorization_code" | "refresh_token"; client_id: string; code?: string; redirect_uri?: string; code_verifier?: string; refresh_token?: string; resource?: string; };

export type OAuthTokenResponse = { access_token: string; token_type: "Bearer"; expires_in: number; refresh_token: string; scope: string; };

export type OAuthRevokeRequest = { token: string; token_type_hint?: string; client_id: string; };

export type AgentConsentRequest = { client: { id: string; name: string; }; redirect_origin: string; redirect_origin_known: boolean; scope: "academy:write" | "admin:write"; resource: string; expires_at: string; };

export type AgentConsentRedirect = { redirect_to: string; };

export type LessonSubtitlesResponse = { video_asset_id: string; clip: boolean; start_seconds: number | null; end_seconds: number | null; tracks: Array<LessonSubtitleTrack>; };

export type LessonSubtitleTrack = { lang: string; label: string; is_default: boolean; version: number; cue_count: number; updated_at: string; cues: Array<SubtitleCue>; };

export type SubtitleCue = { start_ms: number; end_ms: number; text: string; meta?: Record<string, unknown>; };

export type MeetRoomSummary = { id: string; slug: string; title: string; description: string | null; location: string | null; room_kind: "availability" | "exam" | "busy"; auto_finalize: boolean; mode: "day" | "week" | "month"; dates: Array<string>; start_minute: number; end_minute: number; slot_minutes: 15 | 30 | 60; duration_minutes: number; timezone: string; voting_deadline: string; is_club_visible: boolean; status: "open" | "finalized"; finalized_start_at: string | null; finalized_end_at: string | null; finalized_by: string | null; created_by: string; created_by_name: string | null; created_by_handle: string | null; created_by_avatar_url: string | null; created_at: string; invite_count: number; voter_count: number; has_voted: boolean; is_creator: boolean; is_invited: boolean; google_calendar_url: string | null; ics_path: string | null; };

export type MeetRoomCreateInput = { title: string; description?: string | null; location?: string | null; room_kind?: "availability" | "exam" | "busy"; auto_finalize?: boolean; mode: "day" | "week" | "month"; dates: Array<string>; start_minute: number; end_minute: number; slot_minutes?: 15 | 30 | 60; duration_minutes: number; timezone?: string; voting_deadline: string; is_club_visible?: boolean; invite_user_ids?: Array<string>; invite_department_key?: string | null; invite_all_members?: boolean; };

export type MeetRoomActionResponse = unknown;

export type MeetRoomDetail = unknown;

export type MeetInvite = { user_id: string; display_name: string | null; handle: string | null; avatar_url: string | null; role: string; department: string | null; notified_at: string | null; created_at: string; };

export type MeetVote = { user_id: string; display_name: string | null; handle: string | null; avatar_url: string | null; department: string | null; slots: Array<string>; updated_at: string; };

export type MeetWindow = { start_at: string; end_at: string; start_slot: string; end_slot: string; date: string; available_count: number; available_user_ids: Array<string>; };

export type MeetEmailNotification = { attempted: boolean; recipient_count: number; sent_count: number; failed_count: number; error: string | null; };

export type MeetRoomUpdateInput = { room_kind?: "availability" | "exam" | "busy"; auto_finalize?: boolean; };

export type MeetInvitesAddInput = { invite_user_ids?: Array<string>; invite_department_key?: string | null; invite_all_members?: boolean; };

export type MeetInvitesAddResponse = { added_count: number; invites: Array<MeetInvite>; email_notification: MeetEmailNotification; };

export type MeetAvailabilityInput = { slots: Array<string>; };

export type MeetFinalizeInput = { start_at?: string | null; end_at?: string | null; };

export type MeetTickReport = { skipped_locked: boolean; finalized_count: number; finalized_slugs: Array<string>; deleted_finalized_count: number; deleted_empty_count: number; emails_sent: number; emails_failed: number; };
