#!/usr/bin/env python3
"""Check reviewed operation inventory; explicitly probe local dispatch when requested."""

import argparse
import json
from pathlib import Path
import subprocess
import sys

import yaml

ROOT = Path(__file__).resolve().parents[3]
REPORT = ROOT / "docs/BE-OPERATION-COVERAGE.md"
METHODS = {"get", "post", "put", "patch", "delete", "head", "options", "trace"}
# Promotion is a reviewed declaration, not an inference from routing or HTTP errors.
IMPLEMENTED = {
    "adminCreateTableRow": ("apps/api/src/routes/admin-users.ts", "apps/api/src/domain-integration.test.ts"),
    "adminUpdateTableRow": ("apps/api/src/routes/admin-users.ts", "apps/api/src/domain-integration.test.ts"),
    "adminDeleteTableRow": ("apps/api/src/routes/admin-users.ts", "apps/api/src/domain-integration.test.ts"),
    "getMyBadges": ("apps/api/src/routes/badges.ts", "apps/api/src/admin-badges.test.ts"),
    "adminListBadges": ("apps/api/src/routes/badges.ts", "apps/api/src/admin-badges.test.ts"),
    "adminCreateBadge": ("apps/api/src/routes/badges.ts", "apps/api/src/admin-badges.test.ts"),
    "adminGetBadge": ("apps/api/src/routes/badges.ts", "apps/api/src/admin-badges.test.ts"),
    "adminUpdateBadge": ("apps/api/src/routes/badges.ts", "apps/api/src/admin-badges.test.ts"),
    "adminDeleteBadge": ("apps/api/src/routes/badges.ts", "apps/api/src/admin-badges.test.ts"),
    "adminGetBadgeHolders": ("apps/api/src/routes/badges.ts", "apps/api/src/admin-badges.test.ts"),
    "adminAwardBadge": ("apps/api/src/routes/badges.ts", "apps/api/src/admin-badges.test.ts"),
    "adminListAwardHistory": ("apps/api/src/routes/badges.ts", "apps/api/src/admin-badges.test.ts"),
    "adminRevokeBadgeAward": ("apps/api/src/routes/badges.ts", "apps/api/src/admin-badges.test.ts"),
    "adminListExerciseApprovals": ("apps/api/src/routes/admin-courses.ts", "apps/api/src/mcp-agents.test.ts"),
    "adminApproveExercise": ("apps/api/src/routes/admin-courses.ts", "apps/api/src/mcp-agents.test.ts"),
    "adminRevokeExerciseApproval": ("apps/api/src/routes/admin-courses.ts", "apps/api/src/mcp-agents.test.ts"),
    "adminListTracks": ("apps/api/src/routes/admin-courses.ts", "apps/api/src/admin-courses.test.ts"),
    "adminCreateTrack": ("apps/api/src/routes/admin-courses.ts", "apps/api/src/admin-courses.test.ts"),
    "adminUpdateTrack": ("apps/api/src/routes/admin-courses.ts", "apps/api/src/admin-courses.test.ts"),
    "adminDeleteTrack": ("apps/api/src/routes/admin-courses.ts", "apps/api/src/admin-courses.test.ts"),
    "adminReorderTracks": ("apps/api/src/routes/admin-courses.ts", "apps/api/src/admin-courses.test.ts"),
    "adminListCourses": ("apps/api/src/routes/admin-courses.ts", "apps/api/src/admin-courses.test.ts"),
    "adminCreateCourse": ("apps/api/src/routes/admin-courses.ts", "apps/api/src/admin-courses.test.ts"),
    "adminGetCourse": ("apps/api/src/routes/admin-courses.ts", "apps/api/src/admin-courses.test.ts"),
    "adminSaveCourseDraft": ("apps/api/src/routes/admin-courses.ts", "apps/api/src/admin-courses.test.ts"),
    "adminDeleteCourse": ("apps/api/src/routes/admin-courses.ts", "apps/api/src/admin-courses.test.ts"),
    "adminPublishCourse": ("apps/api/src/routes/admin-courses.ts", "apps/api/src/admin-courses.test.ts"),
    "adminUnpublishCourse": ("apps/api/src/routes/admin-courses.ts", "apps/api/src/admin-courses.test.ts"),
    "getMyLearning": ("apps/api/src/routes/academy.ts", "apps/api/src/academy.test.ts"),
    "getMyCertificates": ("apps/api/src/routes/academy.ts", "apps/api/src/academy.test.ts"),
    "listTracks": ("apps/api/src/routes/academy.ts", "apps/api/src/academy.test.ts"),
    "listCourses": ("apps/api/src/routes/academy.ts", "apps/api/src/academy.test.ts"),
    "getCourseDetail": ("apps/api/src/routes/academy.ts", "apps/api/src/academy.test.ts"),
    "getLessonDetail": ("apps/api/src/routes/academy.ts", "apps/api/src/academy.test.ts"),
    "gradeLessonAnswer": ("apps/api/src/routes/academy.ts", "apps/api/src/academy.test.ts"),
    "completeLesson": ("apps/api/src/routes/academy.ts", "apps/api/src/academy.test.ts"),
    "getTestInfo": ("apps/api/src/routes/academy.ts", "apps/api/src/academy.test.ts"),
    "startTestAttempt": ("apps/api/src/routes/academy.ts", "apps/api/src/academy.test.ts"),
    "getTestAttempt": ("apps/api/src/routes/academy.ts", "apps/api/src/academy.test.ts"),
    "saveTestAttempt": ("apps/api/src/routes/academy.ts", "apps/api/src/academy.test.ts"),
    "submitTestAttempt": ("apps/api/src/routes/academy.ts", "apps/api/src/academy.test.ts"),
    "adminListUsers": ("apps/api/src/routes/admin-users.ts", "apps/api/src/admin-users.test.ts"),
    "adminCreateUser": ("apps/api/src/routes/admin-users.ts", "apps/api/src/admin-users.test.ts"),
    "adminUpdateUser": ("apps/api/src/routes/admin-users.ts", "apps/api/src/admin-users.test.ts"),
    "adminResolveNft": ("apps/api/src/routes/admin-users.ts", "apps/api/src/admin-nft-avatar.test.ts"),
    "adminGetSchema": ("apps/api/src/routes/admin-users.ts", "apps/api/src/admin-users.test.ts"),
    "adminListTableRows": ("apps/api/src/routes/admin-users.ts", "apps/api/src/admin-users.test.ts"),
    "adminListAudit": ("apps/api/src/routes/admin-users.ts", "apps/api/src/admin-users.test.ts"),
    "adminListStats": ("apps/api/src/routes/admin-users.ts", "apps/api/src/admin-users.test.ts"),
    "adminCreateStats": ("apps/api/src/routes/admin-users.ts", "apps/api/src/admin-users.test.ts"),
    "adminUpdateStats": ("apps/api/src/routes/admin-users.ts", "apps/api/src/admin-users.test.ts"),
    "adminDeleteStats": ("apps/api/src/routes/admin-users.ts", "apps/api/src/admin-users.test.ts"),
    "adminListPartners": ("apps/api/src/routes/admin-users.ts", "apps/api/src/admin-users.test.ts"),
    "adminCreatePartners": ("apps/api/src/routes/admin-users.ts", "apps/api/src/admin-users.test.ts"),
    "adminUpdatePartners": ("apps/api/src/routes/admin-users.ts", "apps/api/src/admin-users.test.ts"),
    "adminDeletePartners": ("apps/api/src/routes/admin-users.ts", "apps/api/src/admin-users.test.ts"),
    "verifyCertificate": ("apps/api/src/routes/academy.ts", "apps/api/src/academy.test.ts"),
    "adminListRoleRequests": ("apps/api/src/routes/admin-users.ts", "apps/api/src/admin-users.test.ts"),
    "adminApproveRoleRequest": ("apps/api/src/routes/admin-users.ts", "apps/api/src/admin-users.test.ts"),
    "adminRejectRoleRequest": ("apps/api/src/routes/admin-users.ts", "apps/api/src/admin-users.test.ts"),
    "adminListDepartments": ("apps/api/src/routes/admin-users.ts", "apps/api/src/admin-users.test.ts"),
    "adminCreateDepartment": ("apps/api/src/routes/admin-users.ts", "apps/api/src/admin-users.test.ts"),
    "adminUpdateDepartment": ("apps/api/src/routes/admin-users.ts", "apps/api/src/admin-users.test.ts"),
    "adminDeleteDepartment": ("apps/api/src/routes/admin-users.ts", "apps/api/src/admin-users.test.ts"),
    "adminLockUser": ("apps/api/src/routes/admin-users.ts", "apps/api/src/admin-users.test.ts"),
    "adminUnlockUser": ("apps/api/src/routes/admin-users.ts", "apps/api/src/admin-users.test.ts"),
    "getMe": ("apps/api/src/routes/profile.ts", "apps/api/src/profile.test.ts"),
    "patchMe": ("apps/api/src/routes/profile.ts", "apps/api/src/profile.test.ts"),
    "resolveMyNft": ("apps/api/src/routes/profile.ts", "apps/api/src/admin-nft-avatar.test.ts"),
    "getMyProjects": ("apps/api/src/routes/profile.ts", "apps/api/src/profile.test.ts"),
    "createMyProject": ("apps/api/src/routes/profile.ts", "apps/api/src/profile.test.ts"),
    "updateMyProject": ("apps/api/src/routes/profile.ts", "apps/api/src/profile.test.ts"),
    "deleteMyProject": ("apps/api/src/routes/profile.ts", "apps/api/src/profile.test.ts"),
    "listMembers": ("apps/api/src/routes/members.ts", "apps/api/src/members.test.ts"),
    "listFeaturedMembers": ("apps/api/src/routes/members.ts", "apps/api/src/members.test.ts"),
    "getMemberDetail": ("apps/api/src/routes/members.ts", "apps/api/src/members.test.ts"),
    "listPublicStats": ("apps/api/src/routes/public-content.ts", "apps/api/src/public-content.test.ts"),
    "listPublicPartners": ("apps/api/src/routes/public-content.ts", "apps/api/src/public-content.test.ts"),
    "listDepartments": ("apps/api/src/routes/public-content.ts", "apps/api/src/public-content.test.ts"),
    "getHealth": ("apps/api/src/app.ts", "apps/api/src/app.test.ts"),
    "upsertAuthSession": ("apps/api/src/app.ts", "apps/api/src/auth.test.ts"),
    "agentProtectedResourceMetadata": ("apps/api/src/features/agent-access/oauth.ts", "apps/api/src/mcp-agents.test.ts"),
    "agentAuthorizationServerMetadata": ("apps/api/src/features/agent-access/oauth.ts", "apps/api/src/mcp-agents.test.ts"),
    "agentRegisterClient": ("apps/api/src/features/agent-access/oauth.ts", "apps/api/src/mcp-agents.test.ts"),
    "agentAuthorize": ("apps/api/src/features/agent-access/oauth.ts", "apps/api/src/mcp-agents.test.ts"),
    "agentToken": ("apps/api/src/features/agent-access/oauth.ts", "apps/api/src/mcp-agents.test.ts"),
    "agentRevokeToken": ("apps/api/src/features/agent-access/oauth.ts", "apps/api/src/mcp-agents.test.ts"),
    "agentConsentRequest": ("apps/api/src/features/agent-access/oauth.ts", "apps/api/src/mcp-agents.test.ts"),
    "agentConsentApprove": ("apps/api/src/features/agent-access/oauth.ts", "apps/api/src/mcp-agents.test.ts"),
    "agentConsentDeny": ("apps/api/src/features/agent-access/oauth.ts", "apps/api/src/mcp-agents.test.ts"),
    "adminListAgentConnections": ("apps/api/src/features/agent-access/oauth.ts", "apps/api/src/mcp-agents.test.ts"),
    "adminRevokeAgentConnection": ("apps/api/src/features/agent-access/oauth.ts", "apps/api/src/mcp-agents.test.ts"),
    "agentMcp": ("apps/api/src/features/agent-access/mcp.ts", "apps/api/src/mcp-agents.test.ts"),
    "getSocialWorkspace": ("apps/api/src/routes/social.ts", "apps/api/src/social.test.ts"),
    "createSocialPlan": ("apps/api/src/routes/social.ts", "apps/api/src/social.test.ts"),
    "updateSocialPlan": ("apps/api/src/routes/social.ts", "apps/api/src/social.test.ts"),
    "submitSocialPlan": ("apps/api/src/routes/social.ts", "apps/api/src/social.test.ts"),
    "approveSocialPlan": ("apps/api/src/routes/social.ts", "apps/api/src/social.test.ts"),
    "requestSocialPlanChanges": ("apps/api/src/routes/social.ts", "apps/api/src/social.test.ts"),
    "createSocialPost": ("apps/api/src/routes/social.ts", "apps/api/src/social.test.ts"),
    "updateSocialPost": ("apps/api/src/routes/social.ts", "apps/api/src/social.test.ts"),
    "unscheduleSocialPost": ("apps/api/src/routes/social.ts", "apps/api/src/social.test.ts"),
    "rescheduleSocialPost": ("apps/api/src/routes/social.ts", "apps/api/src/social.test.ts"),
    "approveSocialPost": ("apps/api/src/routes/social.ts", "apps/api/src/social.test.ts"),
    "requestSocialPostChanges": ("apps/api/src/routes/social.ts", "apps/api/src/social.test.ts"),
    "batchApproveSocialItems": ("apps/api/src/routes/social.ts", "apps/api/src/social.test.ts"),
    "createSocialSubmission": ("apps/api/src/routes/social.ts", "apps/api/src/social.test.ts"),
    "updateSocialAgent": ("apps/api/src/routes/social.ts", "apps/api/src/social.test.ts"),
    "emergencyPauseSocialAgents": ("apps/api/src/routes/social.ts", "apps/api/src/social.test.ts"),
    "resumeAllSocialAgents": ("apps/api/src/routes/social.ts", "apps/api/src/social.test.ts"),
    "draftSocialCaption": ("apps/api/src/routes/social.ts", "apps/api/src/social.test.ts"),
    "suggestSocialSchedule": ("apps/api/src/routes/social.ts", "apps/api/src/social.test.ts"),
    "connectSocialChannel": ("apps/api/src/routes/social.ts", "apps/api/src/social.test.ts"),
    "disconnectSocialChannel": ("apps/api/src/routes/social.ts", "apps/api/src/social.test.ts"),
    "startSocialChannelOAuth": ("apps/api/src/routes/social.ts", "apps/api/src/social.test.ts"),
    "completeSocialChannelOAuth": ("apps/api/src/routes/social.ts", "apps/api/src/social.test.ts"),
    "runSocialPublisher": ("apps/api/src/routes/social.ts", "apps/api/src/social.test.ts"),
    "getLessonSubtitles": ("apps/api/src/routes/subtitles.ts", "apps/api/src/subtitles.test.ts"),
    "adminListVideos": ("apps/api/src/routes/subtitles.ts", "apps/api/src/subtitles.test.ts"),
    "adminUpsertVideo": ("apps/api/src/routes/subtitles.ts", "apps/api/src/subtitles.test.ts"),
    "adminGetVideo": ("apps/api/src/routes/subtitles.ts", "apps/api/src/subtitles.test.ts"),
    "adminUpdateVideo": ("apps/api/src/routes/subtitles.ts", "apps/api/src/subtitles.test.ts"),
    "adminDeleteVideo": ("apps/api/src/routes/subtitles.ts", "apps/api/src/subtitles.test.ts"),
    "adminGetSubtitleTrack": ("apps/api/src/routes/subtitles.ts", "apps/api/src/subtitles.test.ts"),
    "adminPutSubtitleTrack": ("apps/api/src/routes/subtitles.ts", "apps/api/src/subtitles.test.ts"),
    "adminPatchSubtitleTrack": ("apps/api/src/routes/subtitles.ts", "apps/api/src/subtitles.test.ts"),
    "adminDeleteSubtitleTrack": ("apps/api/src/routes/subtitles.ts", "apps/api/src/subtitles.test.ts"),
    "adminValidateSubtitleTrack": ("apps/api/src/routes/subtitles.ts", "apps/api/src/subtitles.test.ts"),
    "adminPublishSubtitleTrack": ("apps/api/src/routes/subtitles.ts", "apps/api/src/subtitles.test.ts"),
    "adminListSubtitleRevisions": ("apps/api/src/routes/subtitles.ts", "apps/api/src/subtitles.test.ts"),
    "adminGetSubtitleRevision": ("apps/api/src/routes/subtitles.ts", "apps/api/src/subtitles.test.ts"),
    "adminRollbackSubtitleTrack": ("apps/api/src/routes/subtitles.ts", "apps/api/src/subtitles.test.ts"),
    "adminStartSubtitleImport": ("apps/api/src/routes/subtitles.ts", "apps/api/src/subtitles.test.ts"),
    "adminPutSubtitleImportChunk": ("apps/api/src/routes/subtitles.ts", "apps/api/src/subtitles.test.ts"),
    "adminCommitSubtitleImport": ("apps/api/src/routes/subtitles.ts", "apps/api/src/subtitles.test.ts"),
    "adminAbortSubtitleImport": ("apps/api/src/routes/subtitles.ts", "apps/api/src/subtitles.test.ts"),
    "adminListEmails": ("apps/api/src/routes/admin-emails.ts", "apps/api/src/admin-emails.test.ts"),
    "adminPreviewEmailAudience": ("apps/api/src/routes/admin-emails.ts", "apps/api/src/admin-emails.test.ts"),
    "adminSendEmailBroadcast": ("apps/api/src/routes/admin-emails.ts", "apps/api/src/admin-emails.test.ts"),
    "adminUpdateScheduledEmail": ("apps/api/src/routes/admin-emails.ts", "apps/api/src/admin-emails.test.ts"),
    "adminCancelEmailBroadcast": ("apps/api/src/routes/admin-emails.ts", "apps/api/src/admin-emails.test.ts"),
}


def inventory(contract):
    operations = []
    seen = set()
    for path, item in contract["paths"].items():
        for method, operation in item.items():
            if method not in METHODS:
                continue
            operation_id = operation.get("operationId")
            if not operation_id or operation_id in seen:
                raise ValueError("Every operation needs a unique operationId")
            seen.add(operation_id)
            security = operation.get("security", contract.get("security", []))
            access = "public" if security == [] else "admin" if path.startswith("/admin/") else "signed in"
            operations.append({"id": operation_id, "method": method.upper(), "path": path,
                               "access": access, "implemented": operation_id in IMPLEMENTED})
    stale = set(IMPLEMENTED) - seen
    if stale:
        raise ValueError("Removed implementation declarations: " + ", ".join(sorted(stale)))
    for source, tests in IMPLEMENTED.values():
        for evidence in (source, tests):
            if not (ROOT / evidence).is_file():
                raise ValueError("Missing implementation evidence: " + evidence)
    return operations


def render(operations):
    implemented = sum(op["implemented"] for op in operations)
    header = f"""# Backend operation coverage

This inventory is generated from `contracts/openapi.yaml` by `apps/api/scripts/audit-operations.py`.
Run `python3 apps/api/scripts/audit-operations.py --check` from the repository root. The Python environment needs PyYAML (also installed by the existing `openapi-spec-validator==0.9.0` contract-validation setup). Inventory `--check` and `--write` do not import or run the API, Node or a database.

**{implemented}/{len(operations)} operations have reviewed implementation declarations; {len(operations) - implemented} await implementation review. No runtime or live-service success is claimed by this inventory.**

The separate `--probe` mode needs Node 22 and frozen API dependencies. It starts the real `createApp` listener on loopback with an injected identity verifier, in-memory accounts and a database double that permits only `SELECT 1`. This baseline probe checks the two B1/B2 successes, pending `404 not_found` dispatch, missing-token `401`, locked-account `403` and nonadmin `403` for applicable operations. It never connects to Privy, Supabase, Render or production. It does not validate business SQL, schemas, transactions, grading, actual JWT signatures or deployment health. See [staging acceptance](BE-QA-ACCEPTANCE.md) for those independent gates.

The implementation declarations in the audit script must be updated only after reviewing the handler and its domain tests, including a valid successful business request, persistence, ownership and failure cases. Evidence paths must exist; existence alone is not proof that tests passed. New routing modules, a `false` return, an auth denial, validation errors or a missing-record `404` do not establish a completed business endpoint. Entries awaiting review do not automatically mean the current code is a stub.

Use `--write` to refresh this table after a reviewed contract or declaration change; `--check` rejects a stale inventory. Run the affected domain tests separately and record their exact results. The explicit `--probe` also checks inventory freshness, but remains a B1/B2 fixture lane: new domain handlers may need real PostgreSQL integration fixtures or a separately reviewed domain probe. A changed response must fail the baseline probe; never accept 500/422 as a successful implementation or label missing fixtures a passing test. This probe is not a feature-wide CI gate until those fixtures exist.

| Method | Path | operationId | Access | Implementation | Evidence |
|---|---|---|---|---|---|
"""
    rows = []
    for op in operations:
        evidence = IMPLEMENTED.get(op["id"])
        refs = "; ".join(f"`{p}`" for p in evidence) if evidence else "No reviewed implementation declaration"
        status = "Declared implemented" if evidence else "Awaiting implementation review"
        rows.append(f'| {op["method"]} | `{op["path"]}` | `{op["id"]}` | {op["access"]} | {status} | {refs} |')
    return header + "\n".join(rows) + "\n"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--check", action="store_true")
    mode.add_argument("--write", action="store_true")
    mode.add_argument("--probe", action="store_true")
    args = parser.parse_args()
    contract = yaml.safe_load((ROOT / "contracts/openapi.yaml").read_text())
    operations = inventory(contract)
    expected = render(operations)
    if args.write:
        REPORT.write_text(expected)
    elif not REPORT.is_file() or REPORT.read_text() != expected:
        raise ValueError("Coverage report is stale; review declarations and run --write")
    if args.probe:
        subprocess.run(["node", "--experimental-strip-types", str(Path(__file__).with_name("probe-operations.mjs"))],
                       input=json.dumps(operations), text=True, check=True, cwd=ROOT, timeout=60)
    runtime = "local probe PASS" if args.probe else "runtime NOT RUN"
    print(f"Coverage inventory: {sum(op['implemented'] for op in operations)}/{len(operations)} declared implemented; {runtime}; live verification NOT RUN")


if __name__ == "__main__":
    try:
        main()
    except (ValueError, OSError, subprocess.SubprocessError) as error:
        print(f"Operation audit failed: {error}", file=sys.stderr)
        sys.exit(1)
