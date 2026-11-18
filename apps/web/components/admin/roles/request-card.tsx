"use client";

import { useDepartments } from "@/components/admin/admin-counts";
import { Button } from "@/components/ui/button";
import { Avatar } from "@/components/ui/avatar";
import { PositionBadge, RoleBadge } from "@/components/ui/badge";
import { ArrowRightIcon, CheckIcon } from "@/components/ui/icons";
import { formatDateTime, relativeTime } from "@/lib/admin/format";
import { personContact, personName } from "@/lib/admin/parse";
import { departmentText, type RoleRequest } from "@/lib/admin/role-requests";

/**
 * One request (Figma "yêu cầu", 74:1048 desktop / 73:921 mobile): who, current → asked role,
 * department, their message, when; Từ chối / Duyệt while pending, the decision afterwards.
 */
export function RequestCard({
  request,
  onApprove,
  onReject,
}: {
  request: RoleRequest;
  onApprove: () => void;
  onReject: () => void;
}) {
  const { user, decision } = request;
  const { departments } = useDepartments();
  const name = personName(user);
  const contact = personContact(user);
  const pending = request.status === "pending";
  // After approval, show what was actually granted.
  const shownRole = decision?.role && decision.role !== "community" ? decision.role : request.requested_role;
  const shownDept = request.status === "approved" ? (decision?.department ?? null) : request.department;

  return (
    <li className="flex flex-col gap-3 rounded-lg border border-line-subtle bg-surface p-4 transition-colors hover:border-line-strong hover:bg-surface-hover md:flex-row md:items-center md:gap-4 md:px-5">
      <div className="flex min-w-0 flex-1 flex-col gap-3 md:flex-row md:items-center md:gap-4">
        <div className="flex items-center gap-3 md:contents">
          <Avatar name={name} src={user.avatar_url} size={48} />
          <div className="flex min-w-0 flex-1 flex-col gap-1 md:hidden">
            <p className="truncate text-[15px] leading-[1.3] font-medium text-fg">{name}</p>
            {contact && <p className="type-code truncate text-soft">{contact}</p>}
          </div>
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-3 md:gap-[6px]">
          <p className="hidden min-w-0 items-baseline gap-[10px] md:flex">
            <span className="truncate text-[15px] leading-[1.3] font-medium text-fg">{name}</span>
            {contact && <span className="type-code truncate text-soft">{contact}</span>}
          </p>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-[6px]">
            <RoleBadge role={request.from_role} />
            <ArrowRightIcon size={14} className="text-dim" aria-label="lên" />
            <RoleBadge role={shownRole} />
            {request.status === "approved" && decision?.position && <PositionBadge position={decision.position} />}
            <span className="type-body-s text-soft">{departmentText(shownDept, departments)}</span>
          </div>
          {request.message && <p className="type-body-s text-dim">{request.message}</p>}
          {decision && (
            <p className="type-body-s text-soft">
              {request.status === "approved" ? "Đã duyệt" : "Đã từ chối"}
              {decision.by && ` bởi ${personName(decision.by)}`}
              {" · "}
              <time dateTime={decision.at} title={formatDateTime(decision.at)}>
                {relativeTime(decision.at)}
              </time>
              {decision.note && <span className="text-dim"> · “{decision.note}”</span>}
            </p>
          )}
        </div>
      </div>

      {pending && (
        <>
          <time dateTime={request.created_at} title={formatDateTime(request.created_at)} className="type-micro hidden shrink-0 text-dim md:block">
            {relativeTime(request.created_at)}
          </time>
          <div className="flex gap-[10px] md:shrink-0 md:gap-4">
            <Button variant="danger" size="s" onClick={onReject} className="max-md:type-label max-md:flex-1 max-md:py-[14px]" aria-label={`Từ chối ${name}`}>
              Từ chối
            </Button>
            <Button
              variant="secondary"
              size="s"
              onClick={onApprove}
              icon={<CheckIcon size={16} />}
              className="max-md:type-label max-md:flex-1 max-md:py-[14px]"
              aria-label={`Duyệt ${name}`}
            >
              Duyệt
            </Button>
          </div>
        </>
      )}
    </li>
  );
}
