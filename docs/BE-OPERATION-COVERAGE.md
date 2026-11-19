# Backend operation coverage

This inventory is generated from `contracts/openapi.yaml` by `apps/api/scripts/audit-operations.py`.
Run `python3 apps/api/scripts/audit-operations.py --check` from the repository root. The Python environment needs PyYAML (also installed by the existing `openapi-spec-validator==0.9.0` contract-validation setup). Inventory `--check` and `--write` do not import or run the API, Node or a database.

**14/77 operations have reviewed implementation declarations; 63 await implementation review. No runtime or live-service success is claimed by this inventory.**

The separate `--probe` mode needs Node 22 and frozen API dependencies. It starts the real `createApp` listener on loopback with an injected identity verifier, in-memory accounts and a database double that permits only `SELECT 1`. This baseline probe checks the two B1/B2 successes, pending `404 not_found` dispatch, missing-token `401`, locked-account `403` and nonadmin `403` for applicable operations. It never connects to Privy, Supabase, Render or production. It does not validate business SQL, schemas, transactions, grading, actual JWT signatures or deployment health. See [staging acceptance](BE-QA-ACCEPTANCE.md) for those independent gates.

The implementation declarations in the audit script must be updated only after reviewing the handler and its domain tests, including a valid successful business request, persistence, ownership and failure cases. Evidence paths must exist; existence alone is not proof that tests passed. New routing modules, a `false` return, an auth denial, validation errors or a missing-record `404` do not establish a completed business endpoint. Entries awaiting review do not automatically mean the current code is a stub.

Use `--write` to refresh this table after a reviewed contract or declaration change; `--check` rejects a stale inventory. Run the affected domain tests separately and record their exact results. The explicit `--probe` also checks inventory freshness, but remains a B1/B2 fixture lane: new domain handlers may need real PostgreSQL integration fixtures or a separately reviewed domain probe. A changed response must fail the baseline probe; never accept 500/422 as a successful implementation or label missing fixtures a passing test. This probe is not a feature-wide CI gate until those fixtures exist.

| Method | Path | operationId | Access | Implementation | Evidence |
|---|---|---|---|---|---|
| GET | `/health` | `getHealth` | public | Declared implemented | `apps/api/src/app.ts`; `apps/api/src/app.test.ts` |
| POST | `/auth/session` | `upsertAuthSession` | signed in | Declared implemented | `apps/api/src/app.ts`; `apps/api/src/auth.test.ts` |
| GET | `/me` | `getMe` | signed in | Declared implemented | `apps/api/src/routes/profile.ts`; `apps/api/src/profile.test.ts` |
| PATCH | `/me` | `patchMe` | signed in | Declared implemented | `apps/api/src/routes/profile.ts`; `apps/api/src/profile.test.ts` |
| GET | `/me/badges` | `getMyBadges` | signed in | Awaiting implementation review | No reviewed implementation declaration |
| GET | `/me/learning` | `getMyLearning` | signed in | Awaiting implementation review | No reviewed implementation declaration |
| GET | `/me/certificates` | `getMyCertificates` | signed in | Awaiting implementation review | No reviewed implementation declaration |
| GET | `/me/projects` | `getMyProjects` | signed in | Declared implemented | `apps/api/src/routes/profile.ts`; `apps/api/src/profile.test.ts` |
| POST | `/me/projects` | `createMyProject` | signed in | Declared implemented | `apps/api/src/routes/profile.ts`; `apps/api/src/profile.test.ts` |
| PATCH | `/me/projects/{id}` | `updateMyProject` | signed in | Declared implemented | `apps/api/src/routes/profile.ts`; `apps/api/src/profile.test.ts` |
| DELETE | `/me/projects/{id}` | `deleteMyProject` | signed in | Declared implemented | `apps/api/src/routes/profile.ts`; `apps/api/src/profile.test.ts` |
| GET | `/members` | `listMembers` | signed in | Declared implemented | `apps/api/src/routes/members.ts`; `apps/api/src/members.test.ts` |
| GET | `/members/featured` | `listFeaturedMembers` | signed in | Declared implemented | `apps/api/src/routes/members.ts`; `apps/api/src/members.test.ts` |
| GET | `/members/{handle}` | `getMemberDetail` | signed in | Declared implemented | `apps/api/src/routes/members.ts`; `apps/api/src/members.test.ts` |
| GET | `/tracks` | `listTracks` | signed in | Awaiting implementation review | No reviewed implementation declaration |
| GET | `/courses` | `listCourses` | signed in | Awaiting implementation review | No reviewed implementation declaration |
| GET | `/courses/{slug}` | `getCourseDetail` | signed in | Awaiting implementation review | No reviewed implementation declaration |
| GET | `/lessons/{id}` | `getLessonDetail` | signed in | Awaiting implementation review | No reviewed implementation declaration |
| POST | `/lessons/{id}/answers` | `gradeLessonAnswer` | signed in | Awaiting implementation review | No reviewed implementation declaration |
| POST | `/lessons/{id}/complete` | `completeLesson` | signed in | Awaiting implementation review | No reviewed implementation declaration |
| GET | `/tests/{id}` | `getTestInfo` | signed in | Awaiting implementation review | No reviewed implementation declaration |
| POST | `/tests/{id}/attempts` | `startTestAttempt` | signed in | Awaiting implementation review | No reviewed implementation declaration |
| GET | `/tests/attempts/{id}` | `getTestAttempt` | signed in | Awaiting implementation review | No reviewed implementation declaration |
| PATCH | `/tests/attempts/{id}` | `saveTestAttempt` | signed in | Awaiting implementation review | No reviewed implementation declaration |
| POST | `/tests/attempts/{id}/submit` | `submitTestAttempt` | signed in | Awaiting implementation review | No reviewed implementation declaration |
| GET | `/exercises/{id}` | `getExercise` | signed in | Awaiting implementation review | No reviewed implementation declaration |
| POST | `/exercises/{id}/submissions` | `submitExercise` | signed in | Awaiting implementation review | No reviewed implementation declaration |
| GET | `/public/stats` | `listPublicStats` | public | Declared implemented | `apps/api/src/routes/public-content.ts`; `apps/api/src/public-content.test.ts` |
| GET | `/public/partners` | `listPublicPartners` | public | Declared implemented | `apps/api/src/routes/public-content.ts`; `apps/api/src/public-content.test.ts` |
| GET | `/admin/users` | `adminListUsers` | admin | Awaiting implementation review | No reviewed implementation declaration |
| PATCH | `/admin/users/{id}` | `adminUpdateUser` | admin | Awaiting implementation review | No reviewed implementation declaration |
| GET | `/admin/schema` | `adminGetSchema` | admin | Awaiting implementation review | No reviewed implementation declaration |
| GET | `/admin/tables/{table}` | `adminListTableRows` | admin | Awaiting implementation review | No reviewed implementation declaration |
| POST | `/admin/tables/{table}` | `adminCreateTableRow` | admin | Awaiting implementation review | No reviewed implementation declaration |
| PATCH | `/admin/tables/{table}/{id}` | `adminUpdateTableRow` | admin | Awaiting implementation review | No reviewed implementation declaration |
| DELETE | `/admin/tables/{table}/{id}` | `adminDeleteTableRow` | admin | Awaiting implementation review | No reviewed implementation declaration |
| GET | `/admin/audit-log` | `adminListAudit` | admin | Awaiting implementation review | No reviewed implementation declaration |
| GET | `/admin/site_stats` | `adminListStats` | admin | Awaiting implementation review | No reviewed implementation declaration |
| POST | `/admin/site_stats` | `adminCreateStats` | admin | Awaiting implementation review | No reviewed implementation declaration |
| PATCH | `/admin/site_stats/{id}` | `adminUpdateStats` | admin | Awaiting implementation review | No reviewed implementation declaration |
| DELETE | `/admin/site_stats/{id}` | `adminDeleteStats` | admin | Awaiting implementation review | No reviewed implementation declaration |
| GET | `/admin/partners` | `adminListPartners` | admin | Awaiting implementation review | No reviewed implementation declaration |
| POST | `/admin/partners` | `adminCreatePartners` | admin | Awaiting implementation review | No reviewed implementation declaration |
| PATCH | `/admin/partners/{id}` | `adminUpdatePartners` | admin | Awaiting implementation review | No reviewed implementation declaration |
| DELETE | `/admin/partners/{id}` | `adminDeletePartners` | admin | Awaiting implementation review | No reviewed implementation declaration |
| GET | `/certificates/{code}` | `verifyCertificate` | public | Awaiting implementation review | No reviewed implementation declaration |
| GET | `/departments` | `listDepartments` | public | Declared implemented | `apps/api/src/routes/public-content.ts`; `apps/api/src/public-content.test.ts` |
| GET | `/admin/role-requests` | `adminListRoleRequests` | admin | Awaiting implementation review | No reviewed implementation declaration |
| POST | `/admin/role-requests/{id}/approve` | `adminApproveRoleRequest` | admin | Awaiting implementation review | No reviewed implementation declaration |
| POST | `/admin/role-requests/{id}/reject` | `adminRejectRoleRequest` | admin | Awaiting implementation review | No reviewed implementation declaration |
| GET | `/admin/departments` | `adminListDepartments` | admin | Awaiting implementation review | No reviewed implementation declaration |
| POST | `/admin/departments` | `adminCreateDepartment` | admin | Awaiting implementation review | No reviewed implementation declaration |
| PATCH | `/admin/departments/{key}` | `adminUpdateDepartment` | admin | Awaiting implementation review | No reviewed implementation declaration |
| DELETE | `/admin/departments/{key}` | `adminDeleteDepartment` | admin | Awaiting implementation review | No reviewed implementation declaration |
| POST | `/admin/users/{id}/lock` | `adminLockUser` | admin | Awaiting implementation review | No reviewed implementation declaration |
| POST | `/admin/users/{id}/unlock` | `adminUnlockUser` | admin | Awaiting implementation review | No reviewed implementation declaration |
| GET | `/admin/badges` | `adminListBadges` | admin | Awaiting implementation review | No reviewed implementation declaration |
| POST | `/admin/badges` | `adminCreateBadge` | admin | Awaiting implementation review | No reviewed implementation declaration |
| GET | `/admin/badges/{id}` | `adminGetBadge` | admin | Awaiting implementation review | No reviewed implementation declaration |
| PATCH | `/admin/badges/{id}` | `adminUpdateBadge` | admin | Awaiting implementation review | No reviewed implementation declaration |
| DELETE | `/admin/badges/{id}` | `adminDeleteBadge` | admin | Awaiting implementation review | No reviewed implementation declaration |
| GET | `/admin/badges/{id}/holders` | `adminGetBadgeHolders` | admin | Awaiting implementation review | No reviewed implementation declaration |
| POST | `/admin/badges/{id}/awards` | `adminAwardBadge` | admin | Awaiting implementation review | No reviewed implementation declaration |
| GET | `/admin/badge-awards` | `adminListAwardHistory` | admin | Awaiting implementation review | No reviewed implementation declaration |
| POST | `/admin/badge-awards/{id}/revoke` | `adminRevokeBadgeAward` | admin | Awaiting implementation review | No reviewed implementation declaration |
| GET | `/admin/tracks` | `adminListTracks` | admin | Awaiting implementation review | No reviewed implementation declaration |
| POST | `/admin/tracks` | `adminCreateTrack` | admin | Awaiting implementation review | No reviewed implementation declaration |
| PATCH | `/admin/tracks/{key}` | `adminUpdateTrack` | admin | Awaiting implementation review | No reviewed implementation declaration |
| DELETE | `/admin/tracks/{key}` | `adminDeleteTrack` | admin | Awaiting implementation review | No reviewed implementation declaration |
| PUT | `/admin/tracks/order` | `adminReorderTracks` | admin | Awaiting implementation review | No reviewed implementation declaration |
| GET | `/admin/courses` | `adminListCourses` | admin | Awaiting implementation review | No reviewed implementation declaration |
| POST | `/admin/courses` | `adminCreateCourse` | admin | Awaiting implementation review | No reviewed implementation declaration |
| GET | `/admin/courses/{id}` | `adminGetCourse` | admin | Awaiting implementation review | No reviewed implementation declaration |
| PATCH | `/admin/courses/{id}` | `adminSaveCourseDraft` | admin | Awaiting implementation review | No reviewed implementation declaration |
| DELETE | `/admin/courses/{id}` | `adminDeleteCourse` | admin | Awaiting implementation review | No reviewed implementation declaration |
| POST | `/admin/courses/{id}/publish` | `adminPublishCourse` | admin | Awaiting implementation review | No reviewed implementation declaration |
| POST | `/admin/courses/{id}/unpublish` | `adminUnpublishCourse` | admin | Awaiting implementation review | No reviewed implementation declaration |
