# Backend operation coverage

This inventory is generated from `contracts/openapi.yaml` by `apps/api/scripts/audit-operations.py`.
Run `python3 apps/api/scripts/audit-operations.py --check` from the repository root. The Python environment needs PyYAML (also installed by the existing `openapi-spec-validator==0.9.0` contract-validation setup). Inventory `--check` and `--write` do not import or run the API, Node or a database.

**141/143 operations have reviewed implementation declarations; 2 await implementation review. No runtime or live-service success is claimed by this inventory.**

The separate `--probe` mode needs Node 22 and frozen API dependencies. It starts the real `createApp` listener on loopback with an injected identity verifier, in-memory accounts and a database double that permits only `SELECT 1`. This baseline probe checks the two B1/B2 successes, pending `404 not_found` dispatch, missing-token `401`, locked-account `403` and nonadmin `403` for applicable operations. It never connects to Privy, Supabase, Render or production. It does not validate business SQL, schemas, transactions, grading, actual JWT signatures or deployment health. See [staging acceptance](BE-QA-ACCEPTANCE.md) for those independent gates.

The implementation declarations in the audit script must be updated only after reviewing the handler and its domain tests, including a valid successful business request, persistence, ownership and failure cases. Evidence paths must exist; existence alone is not proof that tests passed. New routing modules, a `false` return, an auth denial, validation errors or a missing-record `404` do not establish a completed business endpoint. Entries awaiting review do not automatically mean the current code is a stub.

Use `--write` to refresh this table after a reviewed contract or declaration change; `--check` rejects a stale inventory. Run the affected domain tests separately and record their exact results. The explicit `--probe` also checks inventory freshness, but remains a B1/B2 fixture lane: new domain handlers may need real PostgreSQL integration fixtures or a separately reviewed domain probe. A changed response must fail the baseline probe; never accept 500/422 as a successful implementation or label missing fixtures a passing test. This probe is not a feature-wide CI gate until those fixtures exist.

| Method | Path | operationId | Access | Implementation | Evidence |
|---|---|---|---|---|---|
| GET | `/health` | `getHealth` | public | Declared implemented | `apps/api/src/app.ts`; `apps/api/src/app.test.ts` |
| POST | `/auth/session` | `upsertAuthSession` | signed in | Declared implemented | `apps/api/src/app.ts`; `apps/api/src/auth.test.ts` |
| GET | `/me` | `getMe` | signed in | Declared implemented | `apps/api/src/routes/profile.ts`; `apps/api/src/profile.test.ts` |
| PATCH | `/me` | `patchMe` | signed in | Declared implemented | `apps/api/src/routes/profile.ts`; `apps/api/src/profile.test.ts` |
| POST | `/me/nft/resolve` | `resolveMyNft` | signed in | Declared implemented | `apps/api/src/routes/profile.ts`; `apps/api/src/admin-nft-avatar.test.ts` |
| GET | `/me/badges` | `getMyBadges` | signed in | Declared implemented | `apps/api/src/routes/badges.ts`; `apps/api/src/admin-badges.test.ts` |
| GET | `/me/learning` | `getMyLearning` | signed in | Declared implemented | `apps/api/src/routes/academy.ts`; `apps/api/src/academy.test.ts` |
| GET | `/me/certificates` | `getMyCertificates` | signed in | Declared implemented | `apps/api/src/routes/academy.ts`; `apps/api/src/academy.test.ts` |
| GET | `/me/projects` | `getMyProjects` | signed in | Declared implemented | `apps/api/src/routes/profile.ts`; `apps/api/src/profile.test.ts` |
| POST | `/me/projects` | `createMyProject` | signed in | Declared implemented | `apps/api/src/routes/profile.ts`; `apps/api/src/profile.test.ts` |
| PATCH | `/me/projects/{id}` | `updateMyProject` | signed in | Declared implemented | `apps/api/src/routes/profile.ts`; `apps/api/src/profile.test.ts` |
| DELETE | `/me/projects/{id}` | `deleteMyProject` | signed in | Declared implemented | `apps/api/src/routes/profile.ts`; `apps/api/src/profile.test.ts` |
| GET | `/members` | `listMembers` | signed in | Declared implemented | `apps/api/src/routes/members.ts`; `apps/api/src/members.test.ts` |
| GET | `/members/featured` | `listFeaturedMembers` | signed in | Declared implemented | `apps/api/src/routes/members.ts`; `apps/api/src/members.test.ts` |
| GET | `/members/{handle}` | `getMemberDetail` | signed in | Declared implemented | `apps/api/src/routes/members.ts`; `apps/api/src/members.test.ts` |
| GET | `/tracks` | `listTracks` | signed in | Declared implemented | `apps/api/src/routes/academy.ts`; `apps/api/src/academy.test.ts` |
| GET | `/courses` | `listCourses` | signed in | Declared implemented | `apps/api/src/routes/academy.ts`; `apps/api/src/academy.test.ts` |
| GET | `/courses/{slug}` | `getCourseDetail` | signed in | Declared implemented | `apps/api/src/routes/academy.ts`; `apps/api/src/academy.test.ts` |
| GET | `/lessons/{id}` | `getLessonDetail` | signed in | Declared implemented | `apps/api/src/routes/academy.ts`; `apps/api/src/academy.test.ts` |
| POST | `/lessons/{id}/answers` | `gradeLessonAnswer` | signed in | Declared implemented | `apps/api/src/routes/academy.ts`; `apps/api/src/academy.test.ts` |
| POST | `/lessons/{id}/complete` | `completeLesson` | signed in | Declared implemented | `apps/api/src/routes/academy.ts`; `apps/api/src/academy.test.ts` |
| GET | `/tests/{id}` | `getTestInfo` | signed in | Declared implemented | `apps/api/src/routes/academy.ts`; `apps/api/src/academy.test.ts` |
| POST | `/tests/{id}/attempts` | `startTestAttempt` | signed in | Declared implemented | `apps/api/src/routes/academy.ts`; `apps/api/src/academy.test.ts` |
| GET | `/tests/attempts/{id}` | `getTestAttempt` | signed in | Declared implemented | `apps/api/src/routes/academy.ts`; `apps/api/src/academy.test.ts` |
| PATCH | `/tests/attempts/{id}` | `saveTestAttempt` | signed in | Declared implemented | `apps/api/src/routes/academy.ts`; `apps/api/src/academy.test.ts` |
| POST | `/tests/attempts/{id}/submit` | `submitTestAttempt` | signed in | Declared implemented | `apps/api/src/routes/academy.ts`; `apps/api/src/academy.test.ts` |
| GET | `/exercises/{id}` | `getExercise` | signed in | Awaiting implementation review | No reviewed implementation declaration |
| POST | `/exercises/{id}/submissions` | `submitExercise` | signed in | Awaiting implementation review | No reviewed implementation declaration |
| GET | `/public/stats` | `listPublicStats` | public | Declared implemented | `apps/api/src/routes/public-content.ts`; `apps/api/src/public-content.test.ts` |
| GET | `/public/partners` | `listPublicPartners` | public | Declared implemented | `apps/api/src/routes/public-content.ts`; `apps/api/src/public-content.test.ts` |
| GET | `/admin/users` | `adminListUsers` | admin | Declared implemented | `apps/api/src/routes/admin-users.ts`; `apps/api/src/admin-users.test.ts` |
| POST | `/admin/users` | `adminCreateUser` | admin | Declared implemented | `apps/api/src/routes/admin-users.ts`; `apps/api/src/admin-users.test.ts` |
| PATCH | `/admin/users/{id}` | `adminUpdateUser` | admin | Declared implemented | `apps/api/src/routes/admin-users.ts`; `apps/api/src/admin-users.test.ts` |
| POST | `/admin/nft/resolve` | `adminResolveNft` | admin | Declared implemented | `apps/api/src/routes/admin-users.ts`; `apps/api/src/admin-nft-avatar.test.ts` |
| GET | `/admin/schema` | `adminGetSchema` | admin | Declared implemented | `apps/api/src/routes/admin-users.ts`; `apps/api/src/admin-users.test.ts` |
| GET | `/admin/tables/{table}` | `adminListTableRows` | admin | Declared implemented | `apps/api/src/routes/admin-users.ts`; `apps/api/src/admin-users.test.ts` |
| POST | `/admin/tables/{table}` | `adminCreateTableRow` | admin | Declared implemented | `apps/api/src/routes/admin-users.ts`; `apps/api/src/domain-integration.test.ts` |
| PATCH | `/admin/tables/{table}/{id}` | `adminUpdateTableRow` | admin | Declared implemented | `apps/api/src/routes/admin-users.ts`; `apps/api/src/domain-integration.test.ts` |
| DELETE | `/admin/tables/{table}/{id}` | `adminDeleteTableRow` | admin | Declared implemented | `apps/api/src/routes/admin-users.ts`; `apps/api/src/domain-integration.test.ts` |
| GET | `/admin/audit-log` | `adminListAudit` | admin | Declared implemented | `apps/api/src/routes/admin-users.ts`; `apps/api/src/admin-users.test.ts` |
| GET | `/admin/site_stats` | `adminListStats` | admin | Declared implemented | `apps/api/src/routes/admin-users.ts`; `apps/api/src/admin-users.test.ts` |
| POST | `/admin/site_stats` | `adminCreateStats` | admin | Declared implemented | `apps/api/src/routes/admin-users.ts`; `apps/api/src/admin-users.test.ts` |
| PATCH | `/admin/site_stats/{id}` | `adminUpdateStats` | admin | Declared implemented | `apps/api/src/routes/admin-users.ts`; `apps/api/src/admin-users.test.ts` |
| DELETE | `/admin/site_stats/{id}` | `adminDeleteStats` | admin | Declared implemented | `apps/api/src/routes/admin-users.ts`; `apps/api/src/admin-users.test.ts` |
| GET | `/admin/partners` | `adminListPartners` | admin | Declared implemented | `apps/api/src/routes/admin-users.ts`; `apps/api/src/admin-users.test.ts` |
| POST | `/admin/partners` | `adminCreatePartners` | admin | Declared implemented | `apps/api/src/routes/admin-users.ts`; `apps/api/src/admin-users.test.ts` |
| PATCH | `/admin/partners/{id}` | `adminUpdatePartners` | admin | Declared implemented | `apps/api/src/routes/admin-users.ts`; `apps/api/src/admin-users.test.ts` |
| DELETE | `/admin/partners/{id}` | `adminDeletePartners` | admin | Declared implemented | `apps/api/src/routes/admin-users.ts`; `apps/api/src/admin-users.test.ts` |
| GET | `/certificates/{code}` | `verifyCertificate` | public | Declared implemented | `apps/api/src/routes/academy.ts`; `apps/api/src/academy.test.ts` |
| GET | `/departments` | `listDepartments` | public | Declared implemented | `apps/api/src/routes/public-content.ts`; `apps/api/src/public-content.test.ts` |
| GET | `/admin/role-requests` | `adminListRoleRequests` | admin | Declared implemented | `apps/api/src/routes/admin-users.ts`; `apps/api/src/admin-users.test.ts` |
| POST | `/admin/role-requests/{id}/approve` | `adminApproveRoleRequest` | admin | Declared implemented | `apps/api/src/routes/admin-users.ts`; `apps/api/src/admin-users.test.ts` |
| POST | `/admin/role-requests/{id}/reject` | `adminRejectRoleRequest` | admin | Declared implemented | `apps/api/src/routes/admin-users.ts`; `apps/api/src/admin-users.test.ts` |
| GET | `/admin/departments` | `adminListDepartments` | admin | Declared implemented | `apps/api/src/routes/admin-users.ts`; `apps/api/src/admin-users.test.ts` |
| POST | `/admin/departments` | `adminCreateDepartment` | admin | Declared implemented | `apps/api/src/routes/admin-users.ts`; `apps/api/src/admin-users.test.ts` |
| PATCH | `/admin/departments/{key}` | `adminUpdateDepartment` | admin | Declared implemented | `apps/api/src/routes/admin-users.ts`; `apps/api/src/admin-users.test.ts` |
| DELETE | `/admin/departments/{key}` | `adminDeleteDepartment` | admin | Declared implemented | `apps/api/src/routes/admin-users.ts`; `apps/api/src/admin-users.test.ts` |
| POST | `/admin/users/{id}/lock` | `adminLockUser` | admin | Declared implemented | `apps/api/src/routes/admin-users.ts`; `apps/api/src/admin-users.test.ts` |
| POST | `/admin/users/{id}/unlock` | `adminUnlockUser` | admin | Declared implemented | `apps/api/src/routes/admin-users.ts`; `apps/api/src/admin-users.test.ts` |
| GET | `/admin/badges` | `adminListBadges` | admin | Declared implemented | `apps/api/src/routes/badges.ts`; `apps/api/src/admin-badges.test.ts` |
| POST | `/admin/badges` | `adminCreateBadge` | admin | Declared implemented | `apps/api/src/routes/badges.ts`; `apps/api/src/admin-badges.test.ts` |
| GET | `/admin/badges/{id}` | `adminGetBadge` | admin | Declared implemented | `apps/api/src/routes/badges.ts`; `apps/api/src/admin-badges.test.ts` |
| PATCH | `/admin/badges/{id}` | `adminUpdateBadge` | admin | Declared implemented | `apps/api/src/routes/badges.ts`; `apps/api/src/admin-badges.test.ts` |
| DELETE | `/admin/badges/{id}` | `adminDeleteBadge` | admin | Declared implemented | `apps/api/src/routes/badges.ts`; `apps/api/src/admin-badges.test.ts` |
| GET | `/admin/badges/{id}/holders` | `adminGetBadgeHolders` | admin | Declared implemented | `apps/api/src/routes/badges.ts`; `apps/api/src/admin-badges.test.ts` |
| POST | `/admin/badges/{id}/awards` | `adminAwardBadge` | admin | Declared implemented | `apps/api/src/routes/badges.ts`; `apps/api/src/admin-badges.test.ts` |
| GET | `/admin/badge-awards` | `adminListAwardHistory` | admin | Declared implemented | `apps/api/src/routes/badges.ts`; `apps/api/src/admin-badges.test.ts` |
| POST | `/admin/badge-awards/{id}/revoke` | `adminRevokeBadgeAward` | admin | Declared implemented | `apps/api/src/routes/badges.ts`; `apps/api/src/admin-badges.test.ts` |
| GET | `/admin/exercise-approvals` | `adminListExerciseApprovals` | admin | Declared implemented | `apps/api/src/routes/admin-courses.ts`; `apps/api/src/mcp-agents.test.ts` |
| POST | `/admin/exercise-approvals` | `adminApproveExercise` | admin | Declared implemented | `apps/api/src/routes/admin-courses.ts`; `apps/api/src/mcp-agents.test.ts` |
| DELETE | `/admin/exercise-approvals/{id}` | `adminRevokeExerciseApproval` | admin | Declared implemented | `apps/api/src/routes/admin-courses.ts`; `apps/api/src/mcp-agents.test.ts` |
| GET | `/admin/tracks` | `adminListTracks` | admin | Declared implemented | `apps/api/src/routes/admin-courses.ts`; `apps/api/src/admin-courses.test.ts` |
| POST | `/admin/tracks` | `adminCreateTrack` | admin | Declared implemented | `apps/api/src/routes/admin-courses.ts`; `apps/api/src/admin-courses.test.ts` |
| PATCH | `/admin/tracks/{key}` | `adminUpdateTrack` | admin | Declared implemented | `apps/api/src/routes/admin-courses.ts`; `apps/api/src/admin-courses.test.ts` |
| DELETE | `/admin/tracks/{key}` | `adminDeleteTrack` | admin | Declared implemented | `apps/api/src/routes/admin-courses.ts`; `apps/api/src/admin-courses.test.ts` |
| PUT | `/admin/tracks/order` | `adminReorderTracks` | admin | Declared implemented | `apps/api/src/routes/admin-courses.ts`; `apps/api/src/admin-courses.test.ts` |
| GET | `/admin/courses` | `adminListCourses` | admin | Declared implemented | `apps/api/src/routes/admin-courses.ts`; `apps/api/src/admin-courses.test.ts` |
| POST | `/admin/courses` | `adminCreateCourse` | admin | Declared implemented | `apps/api/src/routes/admin-courses.ts`; `apps/api/src/admin-courses.test.ts` |
| GET | `/admin/courses/{id}` | `adminGetCourse` | admin | Declared implemented | `apps/api/src/routes/admin-courses.ts`; `apps/api/src/admin-courses.test.ts` |
| PATCH | `/admin/courses/{id}` | `adminSaveCourseDraft` | admin | Declared implemented | `apps/api/src/routes/admin-courses.ts`; `apps/api/src/admin-courses.test.ts` |
| DELETE | `/admin/courses/{id}` | `adminDeleteCourse` | admin | Declared implemented | `apps/api/src/routes/admin-courses.ts`; `apps/api/src/admin-courses.test.ts` |
| POST | `/admin/courses/{id}/publish` | `adminPublishCourse` | admin | Declared implemented | `apps/api/src/routes/admin-courses.ts`; `apps/api/src/admin-courses.test.ts` |
| POST | `/admin/courses/{id}/unpublish` | `adminUnpublishCourse` | admin | Declared implemented | `apps/api/src/routes/admin-courses.ts`; `apps/api/src/admin-courses.test.ts` |
| GET | `/.well-known/oauth-protected-resource` | `agentProtectedResourceMetadata` | public | Declared implemented | `apps/api/src/features/agent-access/oauth.ts`; `apps/api/src/mcp-agents.test.ts` |
| GET | `/.well-known/oauth-authorization-server` | `agentAuthorizationServerMetadata` | public | Declared implemented | `apps/api/src/features/agent-access/oauth.ts`; `apps/api/src/mcp-agents.test.ts` |
| POST | `/oauth/register` | `agentRegisterClient` | public | Declared implemented | `apps/api/src/features/agent-access/oauth.ts`; `apps/api/src/mcp-agents.test.ts` |
| GET | `/oauth/authorize` | `agentAuthorize` | public | Declared implemented | `apps/api/src/features/agent-access/oauth.ts`; `apps/api/src/mcp-agents.test.ts` |
| POST | `/oauth/token` | `agentToken` | public | Declared implemented | `apps/api/src/features/agent-access/oauth.ts`; `apps/api/src/mcp-agents.test.ts` |
| POST | `/oauth/revoke` | `agentRevokeToken` | public | Declared implemented | `apps/api/src/features/agent-access/oauth.ts`; `apps/api/src/mcp-agents.test.ts` |
| GET | `/oauth/requests/{request_id}` | `agentConsentRequest` | signed in | Declared implemented | `apps/api/src/features/agent-access/oauth.ts`; `apps/api/src/mcp-agents.test.ts` |
| POST | `/oauth/requests/{request_id}/approve` | `agentConsentApprove` | signed in | Declared implemented | `apps/api/src/features/agent-access/oauth.ts`; `apps/api/src/mcp-agents.test.ts` |
| POST | `/oauth/requests/{request_id}/deny` | `agentConsentDeny` | signed in | Declared implemented | `apps/api/src/features/agent-access/oauth.ts`; `apps/api/src/mcp-agents.test.ts` |
| GET | `/admin/agent-connections` | `adminListAgentConnections` | admin | Declared implemented | `apps/api/src/features/agent-access/oauth.ts`; `apps/api/src/mcp-agents.test.ts` |
| DELETE | `/admin/agent-connections/{id}` | `adminRevokeAgentConnection` | admin | Declared implemented | `apps/api/src/features/agent-access/oauth.ts`; `apps/api/src/mcp-agents.test.ts` |
| POST | `/mcp` | `agentMcp` | signed in | Declared implemented | `apps/api/src/features/agent-access/mcp.ts`; `apps/api/src/mcp-agents.test.ts` |
| GET | `/social/workspace` | `getSocialWorkspace` | signed in | Declared implemented | `apps/api/src/routes/social.ts`; `apps/api/src/social.test.ts` |
| POST | `/social/plans` | `createSocialPlan` | signed in | Declared implemented | `apps/api/src/routes/social.ts`; `apps/api/src/social.test.ts` |
| PATCH | `/social/plans/{id}` | `updateSocialPlan` | signed in | Declared implemented | `apps/api/src/routes/social.ts`; `apps/api/src/social.test.ts` |
| POST | `/social/plans/{id}/submit` | `submitSocialPlan` | signed in | Declared implemented | `apps/api/src/routes/social.ts`; `apps/api/src/social.test.ts` |
| POST | `/social/plans/{id}/approve` | `approveSocialPlan` | signed in | Declared implemented | `apps/api/src/routes/social.ts`; `apps/api/src/social.test.ts` |
| POST | `/social/plans/{id}/request-changes` | `requestSocialPlanChanges` | signed in | Declared implemented | `apps/api/src/routes/social.ts`; `apps/api/src/social.test.ts` |
| POST | `/social/posts` | `createSocialPost` | signed in | Declared implemented | `apps/api/src/routes/social.ts`; `apps/api/src/social.test.ts` |
| PATCH | `/social/posts/{id}` | `updateSocialPost` | signed in | Declared implemented | `apps/api/src/routes/social.ts`; `apps/api/src/social.test.ts` |
| POST | `/social/posts/{id}/unschedule` | `unscheduleSocialPost` | signed in | Declared implemented | `apps/api/src/routes/social.ts`; `apps/api/src/social.test.ts` |
| POST | `/social/posts/{id}/reschedule` | `rescheduleSocialPost` | signed in | Declared implemented | `apps/api/src/routes/social.ts`; `apps/api/src/social.test.ts` |
| POST | `/social/posts/{id}/approve` | `approveSocialPost` | signed in | Declared implemented | `apps/api/src/routes/social.ts`; `apps/api/src/social.test.ts` |
| POST | `/social/posts/{id}/request-changes` | `requestSocialPostChanges` | signed in | Declared implemented | `apps/api/src/routes/social.ts`; `apps/api/src/social.test.ts` |
| POST | `/social/approvals/batch-approve` | `batchApproveSocialItems` | signed in | Declared implemented | `apps/api/src/routes/social.ts`; `apps/api/src/social.test.ts` |
| POST | `/social/submissions` | `createSocialSubmission` | signed in | Declared implemented | `apps/api/src/routes/social.ts`; `apps/api/src/social.test.ts` |
| PATCH | `/social/agents/{id}` | `updateSocialAgent` | signed in | Declared implemented | `apps/api/src/routes/social.ts`; `apps/api/src/social.test.ts` |
| POST | `/social/agents/emergency-pause` | `emergencyPauseSocialAgents` | signed in | Declared implemented | `apps/api/src/routes/social.ts`; `apps/api/src/social.test.ts` |
| POST | `/social/agents/resume-all` | `resumeAllSocialAgents` | signed in | Declared implemented | `apps/api/src/routes/social.ts`; `apps/api/src/social.test.ts` |
| POST | `/social/agents/draft-caption` | `draftSocialCaption` | signed in | Declared implemented | `apps/api/src/routes/social.ts`; `apps/api/src/social.test.ts` |
| POST | `/social/agents/suggest-schedule` | `suggestSocialSchedule` | signed in | Declared implemented | `apps/api/src/routes/social.ts`; `apps/api/src/social.test.ts` |
| POST | `/social/channels/{key}/connect` | `connectSocialChannel` | signed in | Declared implemented | `apps/api/src/routes/social.ts`; `apps/api/src/social.test.ts` |
| POST | `/social/channels/{key}/disconnect` | `disconnectSocialChannel` | signed in | Declared implemented | `apps/api/src/routes/social.ts`; `apps/api/src/social.test.ts` |
| POST | `/social/channels/{key}/oauth/start` | `startSocialChannelOAuth` | signed in | Declared implemented | `apps/api/src/routes/social.ts`; `apps/api/src/social.test.ts` |
| POST | `/social/channels/{key}/oauth/callback` | `completeSocialChannelOAuth` | signed in | Declared implemented | `apps/api/src/routes/social.ts`; `apps/api/src/social.test.ts` |
| POST | `/social/publisher/run` | `runSocialPublisher` | signed in | Declared implemented | `apps/api/src/routes/social.ts`; `apps/api/src/social.test.ts` |
| GET | `/lessons/{id}/subtitles` | `getLessonSubtitles` | signed in | Declared implemented | `apps/api/src/routes/subtitles.ts`; `apps/api/src/subtitles.test.ts` |
| GET | `/admin/emails` | `adminListEmails` | admin | Declared implemented | `apps/api/src/routes/admin-emails.ts`; `apps/api/src/admin-emails.test.ts` |
| POST | `/admin/emails/preview` | `adminPreviewEmailAudience` | admin | Declared implemented | `apps/api/src/routes/admin-emails.ts`; `apps/api/src/admin-emails.test.ts` |
| POST | `/admin/emails/send` | `adminSendEmailBroadcast` | admin | Declared implemented | `apps/api/src/routes/admin-emails.ts`; `apps/api/src/admin-emails.test.ts` |
| PATCH | `/admin/emails/{id}` | `adminUpdateScheduledEmail` | admin | Declared implemented | `apps/api/src/routes/admin-emails.ts`; `apps/api/src/admin-emails.test.ts` |
| POST | `/admin/emails/{id}/cancel` | `adminCancelEmailBroadcast` | admin | Declared implemented | `apps/api/src/routes/admin-emails.ts`; `apps/api/src/admin-emails.test.ts` |
| GET | `/admin/videos` | `adminListVideos` | admin | Declared implemented | `apps/api/src/routes/subtitles.ts`; `apps/api/src/subtitles.test.ts` |
| POST | `/admin/videos` | `adminUpsertVideo` | admin | Declared implemented | `apps/api/src/routes/subtitles.ts`; `apps/api/src/subtitles.test.ts` |
| GET | `/admin/videos/{id}` | `adminGetVideo` | admin | Declared implemented | `apps/api/src/routes/subtitles.ts`; `apps/api/src/subtitles.test.ts` |
| PATCH | `/admin/videos/{id}` | `adminUpdateVideo` | admin | Declared implemented | `apps/api/src/routes/subtitles.ts`; `apps/api/src/subtitles.test.ts` |
| DELETE | `/admin/videos/{id}` | `adminDeleteVideo` | admin | Declared implemented | `apps/api/src/routes/subtitles.ts`; `apps/api/src/subtitles.test.ts` |
| GET | `/admin/videos/{id}/subtitles/{lang}` | `adminGetSubtitleTrack` | admin | Declared implemented | `apps/api/src/routes/subtitles.ts`; `apps/api/src/subtitles.test.ts` |
| PUT | `/admin/videos/{id}/subtitles/{lang}` | `adminPutSubtitleTrack` | admin | Declared implemented | `apps/api/src/routes/subtitles.ts`; `apps/api/src/subtitles.test.ts` |
| PATCH | `/admin/videos/{id}/subtitles/{lang}` | `adminPatchSubtitleTrack` | admin | Declared implemented | `apps/api/src/routes/subtitles.ts`; `apps/api/src/subtitles.test.ts` |
| DELETE | `/admin/videos/{id}/subtitles/{lang}` | `adminDeleteSubtitleTrack` | admin | Declared implemented | `apps/api/src/routes/subtitles.ts`; `apps/api/src/subtitles.test.ts` |
| POST | `/admin/videos/{id}/subtitles/{lang}/validate` | `adminValidateSubtitleTrack` | admin | Declared implemented | `apps/api/src/routes/subtitles.ts`; `apps/api/src/subtitles.test.ts` |
| POST | `/admin/videos/{id}/subtitles/{lang}/publish` | `adminPublishSubtitleTrack` | admin | Declared implemented | `apps/api/src/routes/subtitles.ts`; `apps/api/src/subtitles.test.ts` |
| GET | `/admin/videos/{id}/subtitles/{lang}/revisions` | `adminListSubtitleRevisions` | admin | Declared implemented | `apps/api/src/routes/subtitles.ts`; `apps/api/src/subtitles.test.ts` |
| GET | `/admin/videos/{id}/subtitles/{lang}/revisions/{version}` | `adminGetSubtitleRevision` | admin | Declared implemented | `apps/api/src/routes/subtitles.ts`; `apps/api/src/subtitles.test.ts` |
| POST | `/admin/videos/{id}/subtitles/{lang}/rollback` | `adminRollbackSubtitleTrack` | admin | Declared implemented | `apps/api/src/routes/subtitles.ts`; `apps/api/src/subtitles.test.ts` |
| POST | `/admin/videos/{id}/subtitles/{lang}/imports` | `adminStartSubtitleImport` | admin | Declared implemented | `apps/api/src/routes/subtitles.ts`; `apps/api/src/subtitles.test.ts` |
| PUT | `/admin/videos/{id}/subtitles/{lang}/imports/{sessionId}/chunks/{chunkIndex}` | `adminPutSubtitleImportChunk` | admin | Declared implemented | `apps/api/src/routes/subtitles.ts`; `apps/api/src/subtitles.test.ts` |
| POST | `/admin/videos/{id}/subtitles/{lang}/imports/{sessionId}/commit` | `adminCommitSubtitleImport` | admin | Declared implemented | `apps/api/src/routes/subtitles.ts`; `apps/api/src/subtitles.test.ts` |
| DELETE | `/admin/videos/{id}/subtitles/{lang}/imports/{sessionId}` | `adminAbortSubtitleImport` | admin | Declared implemented | `apps/api/src/routes/subtitles.ts`; `apps/api/src/subtitles.test.ts` |
