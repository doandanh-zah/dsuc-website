"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useDomainHost, useDomainPort } from "@/components/site/use-domain-host";
import { Logo } from "@/components/site/logo";
import { Button, ButtonLink } from "@/components/ui/button";
import {
  AlertCircleIcon,
  CheckIcon,
  ChevronRightIcon,
  GithubIcon,
  InfoIcon,
  LockIcon,
  RefreshIcon,
  ShieldIcon,
  XLogoIcon,
  XSmallIcon,
  ZapIcon,
} from "@/components/ui/icons";
import { adminEntryHref, publicSiteHref } from "@/lib/admin-url";
import { ADMIN_NAV_LABEL_AGENTS, initials, POSITION_LABELS } from "@/lib/admin-nav";
import {
  ACADEMY_WRITE_SCOPE,
  ADMIN_WRITE_SCOPE,
  isAdminWriteScope,
  isConsentUnavailable,
  oauthApi,
  oauthProblem,
  originHost,
  readRequestId,
  scopeLabel,
  scopeTokens,
  type ConsentRequest,
  type OAuthProblem,
} from "@/lib/admin/agent-access";
import { apiFetch } from "@/lib/api/client";
import { ApiError } from "@/lib/api/errors";
import { useMe } from "@/lib/api/use-me";
import { useSession } from "@/lib/auth/session";
import { shortAddress } from "@/lib/auth/wallet";

const api = oauthApi(apiFetch);

type View =
  | { kind: "loading" }
  | { kind: "ready"; request: ConsentRequest }
  | { kind: "problem"; problem: OAuthProblem }
  | { kind: "redirecting"; target: string; allowed: boolean; client: string };

/** Figma "Cho phép agent" (160:6347 / 160:6517) and its states (160:6423 / 160:6591). */
export function OAuthConsent() {
  const params = useSearchParams();
  const requestId = readRequestId(params);
  const session = useSession();
  const [result, setResult] = useState<{ key: string; view: View } | null>(null);
  const [nonce, setNonce] = useState(0);

  // Like AuthGuard: wait for GET /me so the session (token, first-login bootstrap) is wired first.
  const { loading: meLoading, error: meError } = useMe();
  const signedIn = session.ready && session.authenticated && !meLoading;
  const meLocked = meError instanceof ApiError && meError.code === "account_locked";
  // A result belongs to one (request, account, retry); anything else is still loading.
  const key = `${requestId}|${session.privyDid}|${nonce}`;
  const view: View = result?.key === key ? result.view : { kind: "loading" };
  const setView = (v: View) => setResult({ key, view: v });

  // One GET per key. No polling and no automatic retry.
  useEffect(() => {
    if (!requestId || !signedIn || meLocked) return;
    let alive = true;
    api.get(requestId).then(
      (request) => alive && setResult({ key, view: { kind: "ready", request } }),
      (e: unknown) => alive && setResult({ key, view: { kind: "problem", problem: isConsentUnavailable(e) ? "unavailable" : oauthProblem(e) } }),
    );
    return () => {
      alive = false;
    };
  }, [requestId, signedIn, meLocked, key]);

  let body: ReactNode;
  if (!requestId) body = <InvalidCard missing />;
  else if (!session.ready) body = <LoadingCard />;
  else if (!session.authenticated) body = <SignInCard />;
  else if (meLocked) body = <ProblemCard problem="locked" onRetry={() => setNonce((n) => n + 1)} />;
  else if (view.kind === "loading") body = <LoadingCard />;
  else if (view.kind === "redirecting") body = <RedirectingCard {...view} />;
  else if (view.kind === "problem") body = <ProblemCard problem={view.problem} onRetry={() => setNonce((n) => n + 1)} />;
  else body = <ConsentCard request={view.request} requestId={requestId} onDone={setView} />;

  return (
    <div className="flex min-h-dvh flex-1 flex-col items-center bg-bg px-4 py-10 md:py-16">
      <div className="flex w-full max-w-[480px] flex-col items-center gap-6">
        <Logo />
        <main className="w-full">
          {body}
        </main>
        <p className="type-micro text-center text-dim uppercase">admin.dsuc.website/oauth/consent</p>
      </div>
    </div>
  );
}

function Card({ children, label }: { children: ReactNode; label?: string }) {
  return (
    <section aria-label={label} className="flex w-full flex-col gap-5 rounded-xl border border-line bg-surface p-6 md:p-7">
      {children}
    </section>
  );
}

function StateIcon({ tone, children }: { tone: "neutral" | "danger" | "warning"; children: ReactNode }) {
  const style = tone === "danger" ? "bg-(--danger-bg) text-danger" : tone === "warning" ? "bg-(--warning-bg) text-(--warning)" : "bg-surface-hover text-soft";
  return <span aria-hidden="true" className={`inline-flex size-10 items-center justify-center rounded-full ${style}`}>{children}</span>;
}

function StateCard({ icon, tone = "neutral", title, children, action }: { icon: ReactNode; tone?: "neutral" | "danger" | "warning"; title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <Card>
      <StateIcon tone={tone}>{icon}</StateIcon>
      <div className="flex flex-col gap-3">
        <h1 className="type-h4 text-fg">{title}</h1>
        <div className="type-body-s flex flex-col gap-2 text-soft">{children}</div>
      </div>
      {action && <div className="flex flex-col items-start gap-3">{action}</div>}
    </Card>
  );
}

function LoadingCard() {
  return (
    <Card label="Đang tải">
      <div aria-busy="true" className="flex flex-col gap-4">
        <p role="status" className="sr-only">Đang tải yêu cầu…</p>
        <div className="h-6 w-3/4 animate-pulse rounded-sm bg-skeleton" />
        <div className="h-12 animate-pulse rounded-md bg-skeleton" />
        <div className="h-24 animate-pulse rounded-md bg-skeleton" />
      </div>
    </Card>
  );
}

function SignInCard() {
  const { configured, login } = useSession();
  const providers = [
    { label: "Tiếp tục với Google", icon: <GoogleMark /> },
    { label: "Tiếp tục với X", icon: <XLogoIcon size={18} /> },
    { label: "Tiếp tục với GitHub", icon: <GithubIcon size={18} /> },
  ];
  return (
    <StateCard icon={<ShieldIcon />} title="Đăng nhập để tiếp tục">
      <p>Một agent muốn soạn khoá học Academy thay bạn. Đăng nhập bằng tài khoản admin DSUC để xem và cho phép.</p>
      {configured ? (
        <div className="mt-2 flex flex-col gap-3">
          {providers.map((p) => (
            <button
              key={p.label}
              type="button"
              onClick={login}
              className="type-label-s flex items-center gap-3 rounded-md border border-line bg-transparent px-4 py-[14px] text-left text-fg transition-colors hover:border-accent hover:bg-surface-hover"
            >
              {p.icon}
              <span className="flex-1">{p.label}</span>
              <ChevronRightIcon size={16} className="text-dim" />
            </button>
          ))}
        </div>
      ) : (
        <p role="alert" className="text-danger">Đăng nhập chưa được cấu hình trên bản này.</p>
      )}
    </StateCard>
  );
}

function GoogleMark() {
  return (
    <svg width={18} height={18} viewBox="0 0 24 24" aria-hidden="true" focusable="false" className="shrink-0">
      <path fill="currentColor" d="M21.6 12.23c0-.68-.06-1.36-.18-2.02H12v3.83h5.38a4.6 4.6 0 0 1-2 3.02v2.5h3.24c1.9-1.75 2.98-4.33 2.98-7.33z" />
      <path fill="currentColor" d="M12 22c2.7 0 4.96-.9 6.62-2.43l-3.24-2.5c-.9.6-2.04.96-3.38.96-2.6 0-4.8-1.76-5.6-4.12H3.06v2.58A10 10 0 0 0 12 22z" />
      <path fill="currentColor" d="M6.4 13.9a6 6 0 0 1 0-3.8V7.52H3.06a10 10 0 0 0 0 8.96L6.4 13.9z" />
      <path fill="currentColor" d="M12 5.98c1.47 0 2.79.5 3.83 1.5l2.87-2.88A9.6 9.6 0 0 0 12 2 10 10 0 0 0 3.06 7.52L6.4 10.1C7.2 7.74 9.4 5.98 12 5.98z" />
    </svg>
  );
}

function SwitchAccountButton({ variant = "secondary" }: { variant?: "secondary" | "link" }) {
  const { logout, login } = useSession();
  const [busy, setBusy] = useState(false);
  const onClick = async () => {
    setBusy(true);
    try {
      await logout();
      login();
    } finally {
      setBusy(false);
    }
  };
  if (variant === "link") {
    return (
      <button type="button" disabled={busy} onClick={() => void onClick()} className="type-micro shrink-0 text-link uppercase hover:text-fg disabled:text-disabled">
        Đổi tài khoản
      </button>
    );
  }
  return (
    <Button variant="secondary" disabled={busy} onClick={() => void onClick()}>
      Đổi tài khoản
    </Button>
  );
}

function ProblemCard({ problem, onRetry }: { problem: OAuthProblem; onRetry: () => void }) {
  const host = useDomainHost();
  const port = useDomainPort();
  switch (problem) {
    case "not_admin":
      return (
        <StateCard icon={<LockIcon />} tone="danger" title="Tài khoản này không phải admin" action={<><SwitchAccountButton /><a href={publicSiteHref("/", host, port)} className="type-label-s text-soft underline-offset-4 hover:text-fg hover:underline">Về trang chủ</a></>}>
          <p>Chỉ Chủ nhiệm, Phó chủ nhiệm và Core lead mới cho agent soạn khoá học. Agent không nhận được quyền nào từ tài khoản này.</p>
        </StateCard>
      );
    case "locked":
      return (
        <StateCard icon={<LockIcon />} tone="danger" title="Tài khoản đã bị khoá" action={<SwitchAccountButton />}>
          <p>Tài khoản bị khoá không cho agent truy cập được. Vui lòng liên hệ Ban điều hành.</p>
        </StateCard>
      );
    case "expired":
      return <InvalidCard />;
    case "unavailable":
      return (
        <StateCard icon={<ZapIcon />} tone="warning" title="Chưa sẵn sàng" action={<ButtonLink variant="secondary" href={adminEntryHref(host)}>Về Admin</ButtonLink>}>
          <p>Máy chủ MCP cho agent đang được xây dựng nên chưa cho phép được. Hãy thử lại khi tính năng ra mắt.</p>
        </StateCard>
      );
    case "signed_out":
      return <SignInCard />;
    default:
      return (
        <StateCard icon={<AlertCircleIcon />} tone="danger" title="Không tải được yêu cầu" action={<Button variant="secondary" onClick={onRetry}>Thử lại</Button>}>
          <p>Kiểm tra kết nối rồi thử lại. Chưa có quyền nào được cấp.</p>
        </StateCard>
      );
  }
}

function InvalidCard({ missing = false }: { missing?: boolean }) {
  const host = useDomainHost();
  return (
    <StateCard icon={<AlertCircleIcon />} tone="warning" title={missing ? "Thiếu mã yêu cầu" : "Yêu cầu hết hạn hoặc không hợp lệ"} action={<ButtonLink variant="secondary" href={adminEntryHref(host)}>Về Admin</ButtonLink>}>
      <p>
        {missing
          ? "Liên kết này thiếu mã yêu cầu nên không cho phép được. Mở lại từ agent của bạn."
          : "Liên kết cho phép chỉ dùng được một lần và trong thời gian ngắn. Quay lại agent và kết nối lại."}
      </p>
    </StateCard>
  );
}

function RedirectingCard({ target, allowed, client }: { target: string; allowed: boolean; client: string }) {
  return (
    <StateCard icon={<RefreshIcon />} title={`Đang chuyển về ${client}…`} action={<ButtonLink variant="secondary" href={target}>Mở lại {client}</ButtonLink>}>
      <p role="status">{allowed ? "Đã cho phép." : "Đã từ chối."} Nếu trang không tự chuyển sau vài giây, bấm nút bên dưới.</p>
    </StateCard>
  );
}

const ACADEMY_CANNOT = ["Người dùng, role và ban", "Huy hiệu, nội dung trang chủ, dữ liệu", "Ví và tài sản của bạn"];
const ADMIN_CANNOT = ["Ví và tài sản của bạn"];
const ADMIN_CAPABILITIES = [
  { title: "Quản lý & tạo sẵn thành viên theo email", detail: "Duyệt role request, đổi role/position, quản lý ban" },
  { title: "Huy hiệu, nội dung trang chủ & dữ liệu CRUD", detail: "Tạo/trao/thu hồi huy hiệu, site_stats, partners, bảng dữ liệu" },
  { title: "Khoá học Academy & duyệt bài code", detail: "Toàn quyền khoá học; duyệt/thu hồi code exercise (nếu bạn là Chủ nhiệm / Phó chủ nhiệm)" },
  { title: "Audit log & quản lý kết nối agent", detail: "Xem nhật ký thao tác và thu hồi kết nối agent" },
];

function ConsentCard({ request, requestId, onDone }: { request: ConsentRequest; requestId: string; onDone: (v: View) => void }) {
  const { me } = useMe();
  const session = useSession();
  const [busy, setBusy] = useState<"approve" | "deny" | null>(null);
  const [error, setError] = useState<string | null>(null);
  // An origin outside the server allow-list needs an explicit confirmation (docs/BE-MCP-AGENTS.md §3).
  const [confirmed, setConfirmed] = useState(false);
  const sent = useRef(false);

  // The client name is self-declared by an anonymous registration: plain text, marked unverified.
  const client = request.client.name;
  const host = originHost(request.redirect_origin);
  const known = request.redirect_origin_known;
  const address = me?.solana_address ?? session.solanaAddress;
  const name = me?.display_name?.trim() || me?.handle?.trim() || (address ? shortAddress(address) : session.email ?? "Tài khoản của bạn");
  const position = me?.position ? POSITION_LABELS[me.position] : undefined;
  const adminScope = isAdminWriteScope(request.scope);
  const unknownScopes = scopeTokens(request.scope).filter((s) => s !== ACADEMY_WRITE_SCOPE && s !== ADMIN_WRITE_SCOPE);
  const cannot = adminScope ? ADMIN_CANNOT : ACADEMY_CANNOT;

  const decide = async (decision: "approve" | "deny") => {
    if (sent.current) return;
    sent.current = true;
    setBusy(decision);
    setError(null);
    try {
      const target = await api.decide(requestId, decision, request.redirect_origin);
      onDone({ kind: "redirecting", target, allowed: decision === "approve", client });
      window.location.assign(target);
    } catch (e) {
      const problem = oauthProblem(e);
      if (problem === "error") {
        sent.current = false;
        setBusy(null);
        setError(e instanceof Error ? e.message : "Không gửi được lựa chọn. Vui lòng thử lại.");
      } else {
        onDone({ kind: "problem", problem });
      }
    }
  };

  return (
    <Card>
      <h1 className="type-h4 text-fg">Cho phép {client} truy cập DSUC Admin?</h1>

      <div className="flex items-center gap-3">
        <span aria-hidden="true" className="inline-flex size-10 shrink-0 items-center justify-center rounded-md bg-(--blue-muted) text-fg">
          <ZapIcon size={20} />
        </span>
        <div className="flex min-w-0 flex-col">
          <span className="type-label-s truncate text-fg">{client}</span>
          <span className="type-micro truncate text-dim uppercase">MCP client · tên chưa xác minh</span>
        </div>
      </div>

      <div className={`flex flex-col gap-2 rounded-md border px-4 py-3 ${known ? "border-line-subtle bg-bg" : "border-danger/60 bg-danger/10"}`}>
        <p className="type-body-s text-soft">Sau khi chọn, trình duyệt quay về</p>
        <p className="type-code break-all text-fg">{host}</p>
        {!known && (
          <>
            <p role="alert" className="type-body-s flex items-start gap-2 text-fg">
              <AlertCircleIcon size={18} className="mt-[2px] text-danger" />
              <span>Trang này sẽ gửi quyền truy cập tới {request.redirect_origin}, không phải ứng dụng đã biết. Chỉ cho phép nếu chính bạn vừa thêm DSUC vào agent chạy ở địa chỉ này.</span>
            </p>
            <label className="type-body-s flex cursor-pointer items-start gap-3 text-fg">
              <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} className="mt-[3px] size-4 shrink-0 accent-(--yellow)" />
              <span>Tôi đã kiểm tra, <span className="type-code">{host}</span> là agent của tôi.</span>
            </label>
          </>
        )}
      </div>

      <div className="flex flex-col gap-2">
        <p className="type-body-s text-soft">Đăng nhập với</p>
        <div className="flex items-center gap-3 rounded-md border border-line-subtle bg-bg px-4 py-3">
          <span aria-hidden="true" className="type-label-s flex size-8 shrink-0 items-center justify-center rounded-full border border-line bg-(--blue-muted) text-(--role-member)">
            {initials(name)}
          </span>
          <div className="flex min-w-0 flex-1 flex-col items-start gap-1">
            <span className="type-label-s max-w-full truncate text-fg">{name}</span>
            {position && (
              <span className="type-micro inline-flex items-center gap-[6px] rounded-sm border border-(--position-border) px-2 py-[2px] text-(--position)">
                <ShieldIcon size={12} />
                {position}
              </span>
            )}
          </div>
          <SwitchAccountButton variant="link" />
        </div>
      </div>

      {adminScope && (
        <div role="note" className="flex items-start gap-3 rounded-md border border-(--warning)/70 bg-(--warning-bg) px-4 py-3 text-fg">
          <AlertCircleIcon size={18} className="mt-[2px] shrink-0 text-(--warning)" />
          <div className="flex flex-col gap-1">
            <p className="type-label-s text-(--warning)">Cảnh báo: Toàn quyền DSUC Admin</p>
            <p className="type-body-s text-fg">
              Agent sẽ nhận toàn quyền quản trị tương ứng với quyền hiện tại của bạn trên DSUC Admin (không chỉ riêng Academy). Chỉ cho phép nếu bạn hoàn toàn tin tưởng ứng dụng này.
            </p>
          </div>
        </div>
      )}

      <div className="flex flex-col gap-3">
        <h2 className="type-micro text-dim uppercase">{client} sẽ được</h2>
        <ul className="flex flex-col gap-2">
          {adminScope ? (
            ADMIN_CAPABILITIES.map((cap) => (
              <li key={cap.title} className="flex items-start gap-3">
                <span aria-hidden="true" className="mt-[2px] inline-flex size-[18px] shrink-0 items-center justify-center rounded-full bg-(--warning-bg) text-(--warning)">
                  <CheckIcon size={12} />
                </span>
                <span className="flex flex-col gap-1">
                  <span className="type-label-s text-fg">{cap.title}</span>
                  <span className="type-micro text-dim uppercase">{cap.detail}</span>
                </span>
              </li>
            ))
          ) : (
            <li className="flex items-start gap-3">
              <span aria-hidden="true" className="mt-[2px] inline-flex size-[18px] shrink-0 items-center justify-center rounded-full bg-(--success-bg) text-(--success-text)">
                <CheckIcon size={12} />
              </span>
              <span className="flex flex-col gap-1">
                <span className="type-label-s text-fg">Soạn, sửa và xuất bản khoá học Academy</span>
                <span className="type-micro text-dim uppercase">Chương, bài, câu hỏi, bài test, playground</span>
              </span>
            </li>
          )}
          {unknownScopes.map((s) => (
            <li key={s} className="type-body-s flex items-start gap-3 text-fg">
              <AlertCircleIcon size={18} className="text-(--warning)" />
              <span>Quyền khác: <code className="type-code">{scopeLabel(s)}</code></span>
            </li>
          ))}
        </ul>
        <h2 className="type-micro mt-1 text-dim uppercase">Không được</h2>
        <ul className="flex flex-col gap-2">
          {cannot.map((c) => (
            <li key={c} className="type-body-s flex items-center gap-3 text-soft">
              <XSmallIcon size={16} className="text-dim" />
              {c}
            </li>
          ))}
        </ul>
      </div>

      <p className="type-body-s flex items-start gap-2 rounded-md bg-bg px-4 py-3 text-soft">
        <InfoIcon size={16} className="mt-[2px] text-soft" />
        <span>Agent làm thay bạn. Mọi thay đổi ghi vào Audit log kèm tên agent. Thu hồi bất kỳ lúc nào ở Admin › {ADMIN_NAV_LABEL_AGENTS}.</span>
      </p>

      {error && (
        <p role="alert" className="type-body-s flex items-start gap-2 rounded-md border border-danger/50 bg-danger/10 px-4 py-3 text-fg">
          <AlertCircleIcon size={18} className="text-danger" />
          {error}
        </p>
      )}

      <div className="flex flex-col gap-3 md:flex-row-reverse md:justify-start">
        <Button disabled={busy !== null || (!known && !confirmed)} aria-busy={busy === "approve" || undefined} onClick={() => void decide("approve")} className="max-md:w-full max-md:justify-start">
          {busy === "approve" ? "Đang gửi…" : "Cho phép"}
        </Button>
        <Button variant="secondary" disabled={busy !== null} aria-busy={busy === "deny" || undefined} onClick={() => void decide("deny")} className="max-md:w-full max-md:justify-start">
          {busy === "deny" ? "Đang gửi…" : "Từ chối"}
        </Button>
      </div>

      <p className="type-micro text-dim uppercase">Chỉ cho phép nếu bạn vừa thêm DSUC vào agent của mình.</p>
    </Card>
  );
}
