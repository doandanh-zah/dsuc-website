# Backend operation coverage

This inventory is generated from `contracts/openapi.yaml` by `apps/api/scripts/audit-operations.py`.
Run `python3 apps/api/scripts/audit-operations.py --check` from the repository root after the API dependencies are installed. The Python environment needs PyYAML (also installed by the existing `openapi-spec-validator==0.9.0` contract-validation setup). Node 22 runs the local HTTP probe.

**2/77 operations have reviewed implementation declarations; 75 remain contract-only. No operation is claimed live-verified by this report.**

The probe starts the real `createApp` listener on loopback with an injected identity verifier, in-memory accounts and a database double that permits only `SELECT 1`. It checks declared successes, pending `404 not_found` dispatch, missing-token `401`, locked-account `403` and nonadmin `403` for every applicable operation. It never connects to Privy, Supabase, Render or production. It does not validate business SQL, schemas, transactions, grading, actual JWT signatures or deployment health. See [staging acceptance](BE-QA-ACCEPTANCE.md) for those independent gates.

The implementation declarations in the audit script must be updated only after reviewing the handler and its domain tests. New routing modules, a `false` return, an auth denial, validation errors or a missing-record `404` do not establish a completed business endpoint. A new feature may need its own injected database fixtures before this probe can exercise its success path. Use `--write` to refresh this table after a reviewed contract or declaration change; the runtime probe must pass first. `--check` fails when the table is stale or a dispatch expectation changes.

| Method | Path | operationId | Access | Implementation | Evidence |
|---|---|---|---|---|---|
| GET | `/health` | `getHealth` | public | Implemented; local fixtures only | `apps/api/src/app.ts`; `apps/api/src/app.test.ts` |
| POST | `/auth/session` | `upsertAuthSession` | signed in | Implemented; local fixtures only | `apps/api/src/app.ts`; `apps/api/src/auth.test.ts` |
| GET | `/me` | `getMe` | signed in | Contract-only; local dispatch 404 | Pending domain handler and tests |
| PATCH | `/me` | `patchMe` | signed in | Contract-only; local dispatch 404 | Pending domain handler and tests |
| GET | `/me/badges` | `getMyBadges` | signed in | Contract-only; local dispatch 404 | Pending domain handler and tests |
| GET | `/me/learning` | `getMyLearning` | signed in | Contract-only; local dispatch 404 | Pending domain handler and tests |
| GET | `/me/certificates` | `getMyCertificates` | signed in | Contract-only; local dispatch 404 | Pending domain handler and tests |
| GET | `/me/projects` | `getMyProjects` | signed in | Contract-only; local dispatch 404 | Pending domain handler and tests |
| POST | `/me/projects` | `createMyProject` | signed in | Contract-only; local dispatch 404 | Pending domain handler and tests |
| PATCH | `/me/projects/{id}` | `updateMyProject` | signed in | Contract-only; local dispatch 404 | Pending domain handler and tests |
| DELETE | `/me/projects/{id}` | `deleteMyProject` | signed in | Contract-only; local dispatch 404 | Pending domain handler and tests |
| GET | `/members` | `listMembers` | signed in | Contract-only; local dispatch 404 | Pending domain handler and tests |
| GET | `/members/featured` | `listFeaturedMembers` | signed in | Contract-only; local dispatch 404 | Pending domain handler and tests |
| GET | `/members/{handle}` | `getMemberDetail` | signed in | Contract-only; local dispatch 404 | Pending domain handler and tests |
| GET | `/tracks` | `listTracks` | signed in | Contract-only; local dispatch 404 | Pending domain handler and tests |
| GET | `/courses` | `listCourses` | signed in | Contract-only; local dispatch 404 | Pending domain handler and tests |
| GET | `/courses/{slug}` | `getCourseDetail` | signed in | Contract-only; local dispatch 404 | Pending domain handler and tests |
| GET | `/lessons/{id}` | `getLessonDetail` | signed in | Contract-only; local dispatch 404 | Pending domain handler and tests |
| POST | `/lessons/{id}/answers` | `gradeLessonAnswer` | signed in | Contract-only; local dispatch 404 | Pending domain handler and tests |
| POST | `/lessons/{id}/complete` | `completeLesson` | signed in | Contract-only; local dispatch 404 | Pending domain handler and tests |
| GET | `/tests/{id}` | `getTestInfo` | signed in | Contract-only; local dispatch 404 | Pending domain handler and tests |
| POST | `/tests/{id}/attempts` | `startTestAttempt` | signed in | Contract-only; local dispatch 404 | Pending domain handler and tests |
| GET | `/tests/attempts/{id}` | `getTestAttempt` | signed in | Contract-only; local dispatch 404 | Pending domain handler and tests |
| PATCH | `/tests/attempts/{id}` | `saveTestAttempt` | signed in | Contract-only; local dispatch 404 | Pending domain handler and tests |
| POST | `/tests/attempts/{id}/submit` | `submitTestAttempt` | signed in | Contract-only; local dispatch 404 | Pending domain handler and tests |
| GET | `/exercises/{id}` | `getExercise` | signed in | Contract-only; local dispatch 404 | Pending domain handler and tests |
| POST | `/exercises/{id}/submissions` | `submitExercise` | signed in | Contract-only; local dispatch 404 | Pending domain handler and tests |
| GET | `/public/stats` | `listPublicStats` | public | Contract-only; local dispatch 404 | Pending domain handler and tests |
| GET | `/public/partners` | `listPublicPartners` | public | Contract-only; local dispatch 404 | Pending domain handler and tests |
| GET | `/admin/users` | `adminListUsers` | admin | Contract-only; local dispatch 404 | Pending domain handler and tests |
| PATCH | `/admin/users/{id}` | `adminUpdateUser` | admin | Contract-only; local dispatch 404 | Pending domain handler and tests |
| GET | `/admin/schema` | `adminGetSchema` | admin | Contract-only; local dispatch 404 | Pending domain handler and tests |
| GET | `/admin/tables/{table}` | `adminListTableRows` | admin | Contract-only; local dispatch 404 | Pending domain handler and tests |
| POST | `/admin/tables/{table}` | `adminCreateTableRow` | admin | Contract-only; local dispatch 404 | Pending domain handler and tests |
| PATCH | `/admin/tables/{table}/{id}` | `adminUpdateTableRow` | admin | Contract-only; local dispatch 404 | Pending domain handler and tests |
| DELETE | `/admin/tables/{table}/{id}` | `adminDeleteTableRow` | admin | Contract-only; local dispatch 404 | Pending domain handler and tests |
| GET | `/admin/audit-log` | `adminListAudit` | admin | Contract-only; local dispatch 404 | Pending domain handler and tests |
| GET | `/admin/site_stats` | `adminListStats` | admin | Contract-only; local dispatch 404 | Pending domain handler and tests |
| POST | `/admin/site_stats` | `adminCreateStats` | admin | Contract-only; local dispatch 404 | Pending domain handler and tests |
| PATCH | `/admin/site_stats/{id}` | `adminUpdateStats` | admin | Contract-only; local dispatch 404 | Pending domain handler and tests |
| DELETE | `/admin/site_stats/{id}` | `adminDeleteStats` | admin | Contract-only; local dispatch 404 | Pending domain handler and tests |
| GET | `/admin/partners` | `adminListPartners` | admin | Contract-only; local dispatch 404 | Pending domain handler and tests |
| POST | `/admin/partners` | `adminCreatePartners` | admin | Contract-only; local dispatch 404 | Pending domain handler and tests |
| PATCH | `/admin/partners/{id}` | `adminUpdatePartners` | admin | Contract-only; local dispatch 404 | Pending domain handler and tests |
| DELETE | `/admin/partners/{id}` | `adminDeletePartners` | admin | Contract-only; local dispatch 404 | Pending domain handler and tests |
| GET | `/certificates/{code}` | `verifyCertificate` | public | Contract-only; local dispatch 404 | Pending domain handler and tests |
| GET | `/departments` | `listDepartments` | public | Contract-only; local dispatch 404 | Pending domain handler and tests |
| GET | `/admin/role-requests` | `adminListRoleRequests` | admin | Contract-only; local dispatch 404 | Pending domain handler and tests |
| POST | `/admin/role-requests/{id}/approve` | `adminApproveRoleRequest` | admin | Contract-only; local dispatch 404 | Pending domain handler and tests |
| POST | `/admin/role-requests/{id}/reject` | `adminRejectRoleRequest` | admin | Contract-only; local dispatch 404 | Pending domain handler and tests |
| GET | `/admin/departments` | `adminListDepartments` | admin | Contract-only; local dispatch 404 | Pending domain handler and tests |
| POST | `/admin/departments` | `adminCreateDepartment` | admin | Contract-only; local dispatch 404 | Pending domain handler and tests |
| PATCH | `/admin/departments/{key}` | `adminUpdateDepartment` | admin | Contract-only; local dispatch 404 | Pending domain handler and tests |
| DELETE | `/admin/departments/{key}` | `adminDeleteDepartment` | admin | Contract-only; local dispatch 404 | Pending domain handler and tests |
| POST | `/admin/users/{id}/lock` | `adminLockUser` | admin | Contract-only; local dispatch 404 | Pending domain handler and tests |
| POST | `/admin/users/{id}/unlock` | `adminUnlockUser` | admin | Contract-only; local dispatch 404 | Pending domain handler and tests |
| GET | `/admin/badges` | `adminListBadges` | admin | Contract-only; local dispatch 404 | Pending domain handler and tests |
| POST | `/admin/badges` | `adminCreateBadge` | admin | Contract-only; local dispatch 404 | Pending domain handler and tests |
| GET | `/admin/badges/{id}` | `adminGetBadge` | admin | Contract-only; local dispatch 404 | Pending domain handler and tests |
| PATCH | `/admin/badges/{id}` | `adminUpdateBadge` | admin | Contract-only; local dispatch 404 | Pending domain handler and tests |
| DELETE | `/admin/badges/{id}` | `adminDeleteBadge` | admin | Contract-only; local dispatch 404 | Pending domain handler and tests |
| GET | `/admin/badges/{id}/holders` | `adminGetBadgeHolders` | admin | Contract-only; local dispatch 404 | Pending domain handler and tests |
| POST | `/admin/badges/{id}/awards` | `adminAwardBadge` | admin | Contract-only; local dispatch 404 | Pending domain handler and tests |
| GET | `/admin/badge-awards` | `adminListAwardHistory` | admin | Contract-only; local dispatch 404 | Pending domain handler and tests |
| POST | `/admin/badge-awards/{id}/revoke` | `adminRevokeBadgeAward` | admin | Contract-only; local dispatch 404 | Pending domain handler and tests |
| GET | `/admin/tracks` | `adminListTracks` | admin | Contract-only; local dispatch 404 | Pending domain handler and tests |
| POST | `/admin/tracks` | `adminCreateTrack` | admin | Contract-only; local dispatch 404 | Pending domain handler and tests |
| PATCH | `/admin/tracks/{key}` | `adminUpdateTrack` | admin | Contract-only; local dispatch 404 | Pending domain handler and tests |
| DELETE | `/admin/tracks/{key}` | `adminDeleteTrack` | admin | Contract-only; local dispatch 404 | Pending domain handler and tests |
| PUT | `/admin/tracks/order` | `adminReorderTracks` | admin | Contract-only; local dispatch 404 | Pending domain handler and tests |
| GET | `/admin/courses` | `adminListCourses` | admin | Contract-only; local dispatch 404 | Pending domain handler and tests |
| POST | `/admin/courses` | `adminCreateCourse` | admin | Contract-only; local dispatch 404 | Pending domain handler and tests |
| GET | `/admin/courses/{id}` | `adminGetCourse` | admin | Contract-only; local dispatch 404 | Pending domain handler and tests |
| PATCH | `/admin/courses/{id}` | `adminSaveCourseDraft` | admin | Contract-only; local dispatch 404 | Pending domain handler and tests |
| DELETE | `/admin/courses/{id}` | `adminDeleteCourse` | admin | Contract-only; local dispatch 404 | Pending domain handler and tests |
| POST | `/admin/courses/{id}/publish` | `adminPublishCourse` | admin | Contract-only; local dispatch 404 | Pending domain handler and tests |
| POST | `/admin/courses/{id}/unpublish` | `adminUnpublishCourse` | admin | Contract-only; local dispatch 404 | Pending domain handler and tests |
