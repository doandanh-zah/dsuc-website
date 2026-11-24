"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { AdminPageHeader } from "@/components/admin/admin-page-header";
import { Button } from "@/components/ui/button";
import { AlertCircleIcon, InfoIcon, SearchIcon, ZapIcon } from "@/components/ui/icons";
import { Sheet } from "@/components/ui/sheet";
import { Toast } from "@/components/ui/toast";
import {
  MCP_SERVER_URL,
  agentConnectionsApi,
  formatDay,
  grantorName,
  isAdminWriteScope,
  isAlreadyRevoked,
  isEndpointMissing,
  lastUsedLabel,
  mergeAgentPage,
  scopeLabel,
  type AgentConnection,
  type AgentConnectionPage,
} from "@/lib/admin/agent-access";
import { initials } from "@/lib/admin-nav";
import { apiFetch } from "@/lib/api/client";
import { ApiError } from "@/lib/api/errors";

const api = agentConnectionsApi(apiFetch);

type State =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "unavailable" }
  | { kind: "loaded"; page: AgentConnectionPage; loadingMore: boolean };

function message(e: unknown): string {
  return e instanceof ApiError || e instanceof Error ? e.message : "Lỗi không rõ.";
}

const STEPS = [
  `Sao chép URL MCP: ${MCP_SERVER_URL}`,
  "Thêm vào agent: mục Connector hoặc MCP server",
  "Đăng nhập DSUC ở trang hiện ra, bấm Cho phép",
];

/** Figma "Admin · Kết nối agent" (161:6474 / 161:7173) with its states (161:6716, 161:6925, 161:7288). */
export function AgentConnections() {
  const [state, setState] = useState<State>({ kind: "loading" });
  const [nonce, setNonce] = useState(0);
  const [revoking, setRevoking] = useState<AgentConnection | null>(null);
  const [busy, setBusy] = useState(false);
  const [guide, setGuide] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // One request per mount or "Thử lại"; a missing endpoint (404) is final, never retried by itself.
  useEffect(() => {
    let alive = true;
    api.list(null).then(
      (page) => alive && setState({ kind: "loaded", page, loadingMore: false }),
      (e: unknown) => alive && setState(isEndpointMissing(e) ? { kind: "unavailable" } : { kind: "error", message: message(e) }),
    );
    return () => {
      alive = false;
    };
  }, [nonce]);

  const retry = () => {
    setState({ kind: "loading" });
    setNonce((n) => n + 1);
  };

  const loadMore = async () => {
    if (state.kind !== "loaded" || state.page.next_cursor === null || state.loadingMore) return;
    const cursor = state.page.next_cursor;
    setState({ ...state, loadingMore: true });
    try {
      const next = await api.list(cursor);
      setState((cur) => (cur.kind === "loaded" && cur.page.next_cursor === cursor ? { kind: "loaded", page: mergeAgentPage(cur.page, cursor, next), loadingMore: false } : cur));
    } catch (e) {
      setState((cur) => (cur.kind === "loaded" ? { ...cur, loadingMore: false } : cur));
      setNotice(`Không tải thêm được: ${message(e)}`);
    }
  };

  const confirmRevoke = async () => {
    if (!revoking || busy) return;
    const target = revoking;
    setBusy(true);
    setNotice(null);
    try {
      await api.revoke(target.id);
    } catch (e) {
      // Already revoked elsewhere (404, 409 already_revoked): the row is gone either way.
      if (!isAlreadyRevoked(e)) {
        setBusy(false);
        setRevoking(null);
        setNotice(`Chưa thu hồi được ${target.client.name}: ${message(e)}`);
        return;
      }
    }
    setBusy(false);
    setRevoking(null);
    setState((cur) => (cur.kind === "loaded" ? { ...cur, page: { ...cur.page, items: cur.page.items.filter((c) => c.id !== target.id) } } : cur));
    setToast(`Đã thu hồi quyền của ${target.client.name}.`);
  };

  const copy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(MCP_SERVER_URL);
      setToast("Đã sao chép URL MCP.");
    } catch {
      setNotice(`Không sao chép được. Hãy chọn và sao chép tay: ${MCP_SERVER_URL}`);
    }
  }, []);

  const items = state.kind === "loaded" ? state.page.items : [];

  return (
    <>
      <AdminPageHeader
        title="Kết nối agent"
        description="Agent được admin cho phép truy cập DSUC qua MCP theo phạm vi quyền đã duyệt. Thu hồi để chặn ngay."
        action={
          <Button variant="secondary" onClick={() => setGuide(true)} className="max-lg:hidden">
            Hướng dẫn kết nối
          </Button>
        }
      />
      <p className="type-body-s text-soft lg:hidden">Agent được admin cho phép truy cập DSUC qua MCP.</p>

      <McpUrlBox onCopy={() => void copy()} />

      {notice && (
        <div role="alert" className="flex items-start gap-3 rounded-lg border border-danger/50 bg-danger/10 p-4">
          <AlertCircleIcon className="mt-0.5 shrink-0 text-danger" />
          <p className="type-body-s flex-1 break-words text-fg">{notice}</p>
          <Button variant="ghost" size="s" onClick={() => setNotice(null)}>
            Đóng
          </Button>
        </div>
      )}

      {state.kind === "loading" ? (
        <div aria-busy="true" aria-label="Đang tải danh sách agent" className="flex flex-col gap-3">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="flex h-[50px] items-center gap-4 rounded-sm border border-line-subtle px-4">
              <span className="size-[18px] animate-pulse rounded-sm bg-skeleton" />
              <span className="h-3 w-40 animate-pulse rounded-sm bg-skeleton" />
              <span className="h-3 w-32 animate-pulse rounded-sm bg-skeleton" />
            </div>
          ))}
        </div>
      ) : state.kind === "error" ? (
        <div role="alert" className="flex flex-col items-center gap-3 rounded-lg border border-danger/60 bg-danger/10 px-6 py-12 text-center">
          <AlertCircleIcon size={28} className="text-danger" />
          <p className="type-h4 text-fg">Không tải được danh sách</p>
          <p className="type-body-s max-w-[360px] text-soft">Kiểm tra kết nối rồi thử lại. Quyền của agent không đổi. ({state.message})</p>
          <Button variant="secondary" size="s" onClick={retry}>
            Thử lại
          </Button>
        </div>
      ) : items.length === 0 ? (
        <EmptyState unavailable={state.kind === "unavailable"} />
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="type-label-s text-fg" aria-live="polite">
              {items.length}
              {state.kind === "loaded" && state.page.next_cursor ? "+" : ""} client đang có quyền
            </p>
            <p className="type-micro text-dim uppercase max-md:hidden">Admin nào cũng thu hồi được client của admin khác</p>
          </div>

          {/* Desktop table (Figma 161:6474) */}
          <div className="overflow-hidden rounded-lg border border-line max-lg:hidden">
            <table className="w-full border-collapse text-left">
              <caption className="sr-only">Agent đang có quyền</caption>
              <thead>
                <tr className="type-micro text-dim uppercase">
                  <th scope="col" className="px-4 py-3 font-normal">Client</th>
                  <th scope="col" className="px-4 py-3 font-normal">Người cấp</th>
                  <th scope="col" className="px-4 py-3 font-normal">Ngày cấp</th>
                  <th scope="col" className="px-4 py-3 font-normal">Lần dùng cuối</th>
                  <th scope="col" className="px-4 py-3 text-right font-normal">Quyền</th>
                  <th scope="col" className="px-4 py-3 font-normal"><span className="sr-only">Thao tác</span></th>
                </tr>
              </thead>
              <tbody>
                {items.map((c) => (
                  <tr key={c.id} className="border-t border-line-subtle">
                    <td className="px-4 py-3"><ClientCell connection={c} /></td>
                    <td className="px-4 py-3">
                      <span className="flex min-w-0 items-center gap-2">
                        <Initials name={grantorName(c.granted_by)} />
                        <span className="type-label-s truncate text-fg">{grantorName(c.granted_by)}</span>
                      </span>
                    </td>
                    <td className="type-body-s px-4 py-3 text-fg"><time dateTime={c.created_at}>{formatDay(c.created_at)}</time></td>
                    <td className={`type-body-s px-4 py-3 ${c.last_used_at ? "text-fg" : "text-dim"}`}>
                      {c.last_used_at ? <time dateTime={c.last_used_at}>{lastUsedLabel(c.last_used_at)}</time> : lastUsedLabel(null)}
                    </td>
                    <td className="px-4 py-3 text-right"><Scopes scopes={[c.scope]} /></td>
                    <td className="px-4 py-3 text-right">
                      <Button variant="danger" size="s" onClick={() => setRevoking(c)} aria-label={`Thu hồi quyền của ${c.client.name}, cấp bởi ${grantorName(c.granted_by)}`}>
                        Thu hồi
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile cards (Figma 161:7173) */}
          <ul aria-label="Agent đang có quyền" className="flex flex-col gap-4 lg:hidden">
            {items.map((c) => (
              <li key={c.id} className="flex flex-col gap-3 rounded-lg border border-line bg-surface p-4">
                <div className="flex items-start justify-between gap-3">
                  <ClientCell connection={c} />
                  <Scopes scopes={[c.scope]} />
                </div>
                <dl className="type-body-s grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
                  <dt className="type-micro self-center text-dim uppercase">Người cấp</dt>
                  <dd className="truncate text-right text-fg">{grantorName(c.granted_by)}</dd>
                  <dt className="type-micro self-center text-dim uppercase">Ngày cấp</dt>
                  <dd className="text-right text-fg">{formatDay(c.created_at)}</dd>
                  <dt className="type-micro self-center text-dim uppercase">Dùng cuối</dt>
                  <dd className="text-right text-fg">{lastUsedLabel(c.last_used_at)}</dd>
                </dl>
                <Button variant="danger" className="w-full justify-start" onClick={() => setRevoking(c)} aria-label={`Thu hồi quyền của ${c.client.name}, cấp bởi ${grantorName(c.granted_by)}`}>
                  Thu hồi
                </Button>
              </li>
            ))}
          </ul>

          {state.kind === "loaded" && state.page.next_cursor !== null && (
            <Button variant="secondary" className="self-center" disabled={state.loadingMore} aria-busy={state.loadingMore || undefined} onClick={() => void loadMore()}>
              {state.loadingMore ? "Đang tải" : "Tải thêm"}
            </Button>
          )}

          <p className="type-body-s flex items-start gap-2 rounded-md bg-surface px-4 py-3 text-soft max-lg:hidden">
            <InfoIcon size={16} className="mt-[2px]" />
            Mỗi thay đổi agent làm ghi vào Audit log với chip “Agent · tên client” cạnh người cấp. Người cấp mất quyền admin thì client tự hết hiệu lực.
          </p>
        </>
      )}

      <Sheet open={revoking !== null} onClose={() => !busy && setRevoking(null)} label="Thu hồi quyền agent" variant="confirm" bottomOnMobile>
        {revoking && (
          <div className="flex flex-col gap-3 p-6">
            <h2 className="type-h4 text-fg">Thu hồi quyền của {revoking.client.name}?</h2>
            <p className="type-body-s text-soft">
              {revoking.client.name}, cấp bởi {grantorName(revoking.granted_by)} ngày {formatDay(revoking.created_at)}, mất quyền ngay. Lần gọi tiếp theo bị từ chối; muốn dùng lại phải cho phép từ đầu. Thay đổi đã làm vẫn giữ trong khoá học và Audit log.
            </p>
            <div className="mt-3 flex flex-col gap-3 md:flex-row md:justify-end">
              <Button variant="danger" disabled={busy} aria-busy={busy || undefined} onClick={() => void confirmRevoke()} className="max-md:w-full max-md:justify-start md:order-2">
                {busy ? "Đang thu hồi…" : "Thu hồi"}
              </Button>
              <Button variant="secondary" disabled={busy} onClick={() => setRevoking(null)} autoFocus className="max-md:w-full max-md:justify-start md:order-1">
                Huỷ
              </Button>
            </div>
          </div>
        )}
      </Sheet>

      <Sheet open={guide} onClose={() => setGuide(false)} label="Hướng dẫn kết nối agent" variant="confirm" bottomOnMobile>
        <div className="flex flex-col gap-4 p-6">
          <h2 className="type-h4 text-fg">Hướng dẫn kết nối</h2>
          <Steps />
          <p className="type-body-s text-soft">Chỉ admin (Chủ nhiệm, Phó chủ nhiệm, Core lead) cho phép được. Agent chỉ hoạt động trong phạm vi quyền (scope) bạn đã duyệt.</p>
          <div className="flex justify-end">
            <Button variant="secondary" onClick={() => setGuide(false)} autoFocus>
              Đóng
            </Button>
          </div>
        </div>
      </Sheet>

      <Toast message={toast} onDone={() => setToast(null)} />
    </>
  );
}

function McpUrlBox({ onCopy }: { onCopy: () => void }) {
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-line bg-surface p-4 md:flex-row md:items-center md:gap-4">
      <div className="flex min-w-0 flex-1 items-start gap-3 md:items-center">
        <ZapBadge />
        <div className="flex min-w-0 flex-col gap-1">
          <p className="type-body-s text-soft" id="mcp-url-label">URL MCP để thêm vào agent</p>
          <code aria-labelledby="mcp-url-label" className="type-code break-all text-fg select-all">{MCP_SERVER_URL}</code>
        </div>
      </div>
      <p className="type-micro text-dim uppercase max-lg:hidden">Quyền theo phạm vi đã duyệt · đăng nhập OAuth</p>
      <Button variant="secondary" size="s" onClick={onCopy} className="self-start md:self-center">
        Sao chép
      </Button>
    </div>
  );
}

function ZapBadge() {
  return (
    <span aria-hidden="true" className="inline-flex size-8 shrink-0 items-center justify-center rounded-sm bg-(--blue-muted) text-fg">
      <ZapIcon size={16} />
    </span>
  );
}

function ClientCell({ connection }: { connection: AgentConnection }) {
  return (
    <span className="flex min-w-0 items-center gap-3">
      <ZapBadge />
      <span className="flex min-w-0 flex-col">
        <span className="type-label-s truncate text-fg">{connection.client.name}</span>
        <span className="type-micro truncate text-dim uppercase">MCP client</span>
      </span>
    </span>
  );
}

function Initials({ name }: { name: string }) {
  return (
    <span aria-hidden="true" className="type-micro flex size-7 shrink-0 items-center justify-center rounded-full border border-line bg-(--blue-muted) tracking-normal text-(--role-member)">
      {initials(name)}
    </span>
  );
}

function Scopes({ scopes }: { scopes: string[] }) {
  if (scopes.length === 0) return <span className="type-micro text-dim">—</span>;
  return (
    <span className="inline-flex flex-wrap justify-end gap-1">
      {scopes.map((s) => {
        const isAdminScope = isAdminWriteScope(s);
        return (
          <span
            key={s}
            className={`type-micro rounded-sm px-2 py-[2px] whitespace-nowrap uppercase ${
              isAdminScope
                ? "border border-(--warning)/60 bg-(--warning-bg) text-(--warning)"
                : "bg-(--blue-muted) text-(--role-member)"
            }`}
          >
            {scopeLabel(s)}
          </span>
        );
      })}
    </span>
  );
}

function Steps() {
  return (
    <ol className="flex flex-col gap-3">
      {STEPS.map((s, i) => (
        <li key={s} className="type-body-s flex items-start gap-3 break-words text-fg">
          <span aria-hidden="true" className="type-micro flex size-6 shrink-0 items-center justify-center rounded-sm bg-(--blue-muted) tracking-normal text-fg">
            {i + 1}
          </span>
          <span className="min-w-0">{s}</span>
        </li>
      ))}
    </ol>
  );
}

function EmptyState({ unavailable }: { unavailable: boolean }): ReactNode {
  return (
    <div className="flex flex-col gap-4 lg:max-w-[352px]">
      <div className="flex flex-col items-center gap-3 rounded-lg border border-line-subtle bg-surface px-6 py-12 text-center">
        <SearchIcon size={24} className="text-dim" />
        <p className="type-h4 text-fg">Chưa có agent nào được kết nối</p>
        <p className="type-body-s text-soft">Thêm URL MCP vào agent (connector / MCP server), đăng nhập bằng tài khoản admin rồi bấm Cho phép.</p>
        {unavailable && (
          <p role="status" className="type-body-s mt-1 flex items-start gap-2 rounded-md bg-(--warning-bg) px-3 py-2 text-left text-fg">
            <InfoIcon size={16} className="mt-[2px] text-(--warning)" />
            Máy chủ MCP đang được xây dựng. Danh sách sẽ hiện ở đây khi tính năng ra mắt.
          </p>
        )}
      </div>
      <div className="rounded-lg border border-line-subtle bg-surface p-4">
        <Steps />
      </div>
    </div>
  );
}
