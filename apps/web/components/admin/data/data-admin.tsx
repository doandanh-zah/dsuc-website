"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AdminPageHeader } from "@/components/admin/admin-page-header";
import { Cell, EnumTag, relativeOrDate } from "@/components/admin/data/cells";
import { RowDrawer } from "@/components/admin/data/row-drawer";
import { RowMenu } from "@/components/admin/users/row-menu";
import { Button } from "@/components/ui/button";
import { AlertCircleIcon, FileTextIcon, PencilIcon, PlusIcon, SearchIcon, TrashIcon } from "@/components/ui/icons";
import { SelectField } from "@/components/ui/select-field";
import { Sheet } from "@/components/ui/sheet";
import { Toast } from "@/components/ui/toast";
import {
  dataApi,
  DATA_PAGE_SIZE,
  filterFields,
  filterValues,
  KIND_LEGEND,
  listColumns,
  matchRows,
  shortId,
  titleField,
  type AdminPage,
  type AdminRow,
  type AdminTable,
} from "@/lib/admin/data";
import { apiFetch } from "@/lib/api/client";

const api = dataApi(apiFetch);
const SEARCH_DEBOUNCE_MS = 300;

type Filter = { field: string; value: string } | null;

function message(e: unknown): string {
  return e instanceof Error && e.message ? e.message : "Lỗi không xác định.";
}

/** Admin · Dữ liệu (CRUD) (Figma 74:1169, 74:1493, 74:1900): any allowlisted table, from /admin/schema. */
export function DataAdmin() {
  const [tables, setTables] = useState<AdminTable[] | null>(null);
  const [schemaError, setSchemaError] = useState<string | null>(null);
  const [tableName, setTableName] = useState<string | null>(null);
  const table = tables?.find((t) => t.name === tableName) ?? null;

  const [query, setQuery] = useState("");
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>(null);
  const [filterOpen, setFilterOpen] = useState(false);
  // Cursor pagination: the cursors of the pages before this one, so "Trước" can go back.
  const [cursors, setCursors] = useState<(string | null)[]>([null]);
  const [page, setPage] = useState<AdminPage | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<{ row: AdminRow | null } | null>(null);
  const [deleting, setDeleting] = useState<AdminRow[] | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Bumped to refetch the schema (row counts change after each write).
  const [schemaNonce, setSchemaNonce] = useState(0);
  useEffect(() => {
    let alive = true;
    api.schema().then(
      (loaded) => {
        if (!alive) return;
        setSchemaError(null);
        setTables(loaded);
        setTableName((cur) => (cur && loaded.some((t) => t.name === cur) ? cur : (loaded[0]?.name ?? null)));
      },
      (e: unknown) => alive && setSchemaError(message(e)),
    );
    return () => {
      alive = false;
    };
  }, [schemaNonce]);
  const loadSchema = useCallback(() => setSchemaNonce((n) => n + 1), []);

  useEffect(() => {
    const t = setTimeout(() => {
      setQ(query);
      setCursors([null]);
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [query]);

  const cursor = cursors[cursors.length - 1];
  useEffect(() => {
    if (!tableName) return;
    let alive = true;
    api.list(tableName, { cursor, limit: DATA_PAGE_SIZE, q, filter }).then(
      (loaded) => {
        if (!alive) return;
        setPage(loaded);
        setLoadError(null);
      },
      (e: unknown) => {
        if (!alive) return;
        setPage(null);
        setLoadError(message(e));
      },
    );
    return () => {
      alive = false;
    };
  }, [tableName, cursor, q, filter, nonce]);

  const pickTable = (name: string) => {
    if (name === tableName) return;
    setTableName(name);
    setQuery("");
    setQ("");
    setFilter(null);
    setFilterOpen(false);
    setCursors([null]);
    setPage(null);
    setSelected(new Set());
  };

  /** After a write: refetch the page and the counts quietly. */
  const refresh = (note: string) => {
    setToast(note);
    setNonce((n) => n + 1);
    setSelected(new Set());
    loadSchema();
  };

  const fields = useMemo(() => table?.fields ?? [], [table]);
  const columns = useMemo(() => listColumns(fields), [fields]);
  const title = titleField(fields);
  const filterable = filterFields(fields);
  // The server may ignore q / filter (not in the contract yet): apply them to the loaded rows too.
  const rows = useMemo(() => (page ? matchRows(page.items, fields, q, filter) : []), [page, fields, q, filter]);
  const offset = (cursors.length - 1) * DATA_PAGE_SIZE;
  const total = page?.total ?? table?.row_count ?? null;

  const toggleBool = async (row: AdminRow, field: string, value: boolean) => {
    if (!tableName) return;
    setPage((cur) => cur && { ...cur, items: cur.items.map((r) => (r.id === row.id ? { ...r, [field]: value } : r)) });
    try {
      await api.update(tableName, row.id, { [field]: value });
      refresh(`Đã đổi ${field} của dòng ${shortId(row.id)}.`);
    } catch (e) {
      setActionError(`Không lưu được ${field}: ${message(e)}`);
      setNonce((n) => n + 1);
    }
  };

  const save = async (row: AdminRow | null, record: Record<string, unknown>) => {
    if (!tableName) return;
    if (row) await api.update(tableName, row.id, record);
    else await api.create(tableName, record);
    setEditing(null);
    refresh(row ? `Đã lưu dòng ${shortId(row.id)}.` : "Đã thêm dòng.");
  };

  const removeRows = async (targets: AdminRow[]) => {
    if (!tableName) return;
    setDeleting(null);
    setEditing(null);
    const failed: string[] = [];
    for (const r of targets) {
      try {
        await api.remove(tableName, r.id);
      } catch (e) {
        failed.push(`${shortId(r.id)} (${message(e)})`);
      }
    }
    if (failed.length) setActionError(`Không xoá được: ${failed.join(", ")}`);
    refresh(`Đã xoá ${targets.length - failed.length} dòng.`);
  };

  const allChecked = rows.length > 0 && rows.every((r) => selected.has(r.id));
  const toggleAll = () => setSelected(allChecked ? new Set() : new Set(rows.map((r) => r.id)));
  const toggleOne = (rowId: string) =>
    setSelected((cur) => {
      const next = new Set(cur);
      if (next.has(rowId)) next.delete(rowId);
      else next.add(rowId);
      return next;
    });

  const filterField = filterable.find((f) => f.name === filter?.field) ?? filterable[0] ?? null;

  if (schemaError) {
    return (
      <>
        <AdminPageHeader title="Dữ liệu (CRUD)" />
        <div role="alert" className="flex flex-col items-start gap-3 rounded-lg border border-danger/50 bg-danger/10 p-5">
          <p className="type-body-s text-fg">Không tải được schema: {schemaError}</p>
          <Button variant="secondary" size="s" onClick={loadSchema}>
            Thử lại
          </Button>
        </div>
      </>
    );
  }

  return (
    <>
      <AdminPageHeader title="Dữ liệu (CRUD)" description="Sửa các bảng trong allowlist. Cột và form sinh tự động từ schema backend trả về." />

      <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:gap-6">
        {/* Table picker: list from 1024px, a select below. */}
        <nav aria-labelledby="tables-title" className="hidden w-[170px] shrink-0 flex-col gap-1 lg:flex">
          <p id="tables-title" className="type-micro pb-2 text-dim">
            Bảng (allowlist)
          </p>
          {tables === null
            ? [0, 1, 2].map((i) => <span key={i} className="h-9 animate-pulse rounded-md bg-skeleton" />)
            : tables.map((t) => (
                <button
                  key={t.name}
                  type="button"
                  onClick={() => pickTable(t.name)}
                  aria-current={t.name === tableName ? "true" : undefined}
                  className={`type-code flex items-center justify-between gap-2 rounded-md px-[10px] py-2 text-left transition-colors ${
                    t.name === tableName ? "bg-surface-selected text-fg shadow-[inset_0_0_0_1px_var(--line)]" : "text-soft hover:bg-surface-hover hover:text-fg"
                  }`}
                >
                  <span className="truncate">{t.name}</span>
                  {t.row_count !== null && <span className="type-micro text-dim">{t.row_count}</span>}
                </button>
              ))}
        </nav>
        {tables && tableName && (
          <SelectField
            className="lg:hidden"
            label="Bảng"
            options={tables.map((t) => ({ value: t.name, label: t.row_count !== null ? `${t.name} · ${t.row_count} dòng` : t.name }))}
            value={tableName}
            onChange={(e) => pickTable(e.target.value)}
          />
        )}

        <section aria-label={tableName ? `Bảng ${tableName}` : "Bảng"} className="flex min-w-0 flex-1 flex-col gap-4">
          <div className="flex flex-wrap items-center gap-[10px]">
            <label className="flex h-[46px] min-w-0 flex-1 items-center gap-[10px] rounded-md border border-line bg-raised px-[14px] focus-within:border-accent focus-within:shadow-[0_0_0_2px_#02040b,0_0_0_4px_var(--yellow)] md:h-10 md:w-[240px] md:flex-none">
              <SearchIcon size={16} className="text-soft" />
              <span className="sr-only">Tìm trong {tableName}</span>
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={tableName ? `Tìm trong ${tableName}…` : "Tìm…"}
                maxLength={80}
                className="type-body-s min-w-0 flex-1 bg-transparent text-fg outline-none placeholder:text-dim"
              />
            </label>
            {filterable.length > 0 && (
              <Button
                variant="secondary"
                size="s"
                aria-expanded={filterOpen}
                aria-controls="data-filter"
                className="h-[46px] md:h-10"
                onClick={() => setFilterOpen((o) => !o)}
                icon={<FilterIcon />}
              >
                <span className="max-md:sr-only">{filter ? `Lọc · ${filter.field}` : "Lọc"}</span>
              </Button>
            )}
            <span className="hidden flex-1 md:block" />
            {selected.size > 0 && (
              <Button variant="danger" size="s" icon={<TrashIcon size={16} />} onClick={() => setDeleting(rows.filter((r) => selected.has(r.id)))}>
                Xoá {selected.size} dòng
              </Button>
            )}
            <span className="hidden md:contents">
              <Button size="s" icon={<PlusIcon size={16} />} disabled={!table} onClick={() => setEditing({ row: null })}>
                Thêm dòng
              </Button>
            </span>
          </div>

          {filterOpen && filterField && (
            <div id="data-filter" className="flex flex-col gap-3 rounded-lg border border-line-subtle bg-surface p-4 md:flex-row md:items-end">
              <SelectField
                label="Cột"
                options={filterable.map((f) => ({ value: f.name, label: f.name }))}
                value={filterField.name}
                onChange={(e) => {
                  setCursors([null]);
                  setFilter(null);
                  const next = filterable.find((f) => f.name === e.target.value);
                  if (next) setFilter({ field: next.name, value: filterValues(next, page?.items ?? [])[0] ?? "" });
                }}
              />
              <SelectField
                label="Giá trị"
                options={filterValues(filterField, page?.items ?? []).map((v) => ({ value: v, label: v }))}
                placeholder="Tất cả"
                value={filter?.field === filterField.name ? filter.value : ""}
                onChange={(e) => {
                  setCursors([null]);
                  setFilter(e.target.value ? { field: filterField.name, value: e.target.value } : null);
                }}
              />
              <Button variant="ghost" size="s" className="md:mb-1.5" onClick={() => setFilter(null)} disabled={!filter}>
                Bỏ lọc
              </Button>
            </div>
          )}

          {actionError && (
            <div role="alert" className="flex items-start gap-3 rounded-lg border border-danger/50 bg-danger/10 p-4">
              <AlertCircleIcon className="mt-0.5 shrink-0 text-danger" />
              <p className="type-body-s flex-1 text-fg">{actionError}</p>
              <Button variant="ghost" size="s" onClick={() => setActionError(null)}>
                Đóng
              </Button>
            </div>
          )}

          {loadError ? (
            <div role="alert" className="flex flex-col items-start gap-3 rounded-lg border border-danger/50 bg-danger/10 p-5">
              <p className="type-body-s text-fg">Không tải được bảng: {loadError}</p>
              <Button variant="secondary" size="s" onClick={() => setNonce((n) => n + 1)}>
                Thử lại
              </Button>
            </div>
          ) : page === null || !table ? (
            <div aria-busy="true" aria-label="Đang tải" className="overflow-hidden rounded-lg border border-line-subtle">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="flex h-14 items-center border-t border-line-subtle px-4 first:border-t-0">
                  <span className="h-3 w-1/2 animate-pulse rounded-full bg-skeleton" />
                </div>
              ))}
            </div>
          ) : rows.length === 0 ? (
            <div className="flex flex-col items-center gap-3 rounded-lg border border-line-subtle bg-raised px-6 py-14 text-center">
              <FileTextIcon size={22} className="text-soft" />
              <p className="type-h4 text-fg">{q || filter ? "Không có dòng nào khớp" : `Bảng ${table.name} chưa có dòng nào`}</p>
              {q || filter ? (
                <Button
                  variant="secondary"
                  size="s"
                  onClick={() => {
                    setQuery("");
                    setFilter(null);
                  }}
                >
                  Xoá bộ lọc
                </Button>
              ) : (
                <Button size="s" icon={<PlusIcon size={16} />} onClick={() => setEditing({ row: null })}>
                  Thêm dòng
                </Button>
              )}
            </div>
          ) : (
            <>
              {/* Mobile cards (Figma 74:1900). */}
              <ul className="flex flex-col gap-3 md:hidden">
                {rows.map((r) => {
                  const bool = fields.find((f) => f.kind === "bool");
                  const updated = typeof r.updated_at === "string" ? r.updated_at : null;
                  return (
                    <li key={r.id} className="flex items-start gap-3 rounded-lg border border-line-subtle bg-surface p-4">
                      <div className="flex min-w-0 flex-1 flex-col gap-2">
                        <p className="truncate text-[15px] leading-[1.3] font-medium text-fg">{title ? String(r[title.name] ?? shortId(r.id)) : shortId(r.id)}</p>
                        <div className="flex flex-wrap items-center gap-2">
                          {fields
                            .filter((f) => f.kind === "enum" && r[f.name])
                            .map((f) => (
                              <EnumTag key={f.name} value={String(r[f.name])} />
                            ))}
                          {bool && (
                            <span
                              className={`type-micro rounded-sm px-2 py-0.5 ${
                                r[bool.name] === true ? "bg-[rgba(62,224,143,0.12)] text-(--success-text)" : "bg-surface-hover text-dim"
                              }`}
                            >
                              {r[bool.name] === true ? bool.name : bool.name === "published" ? "Nháp" : `không ${bool.name}`}
                            </span>
                          )}
                        </div>
                        <p className="type-code truncate text-dim">
                          {shortId(r.id)}
                          {updated && ` · ${relativeOrDate(updated)}`}
                        </p>
                      </div>
                      <RowMenu
                        label={`Thao tác cho dòng ${shortId(r.id)}`}
                        items={[
                          { label: "Sửa dòng", icon: <PencilIcon size={16} />, onSelect: () => setEditing({ row: r }) },
                          { label: "Xoá dòng", icon: <TrashIcon size={16} />, danger: true, onSelect: () => setDeleting([r]) },
                        ]}
                      />
                    </li>
                  );
                })}
              </ul>

              {/* Desktop table (Figma 74:1228): header shows the column name and its type. */}
              <div className="hidden overflow-x-auto rounded-lg border border-line-subtle md:block" tabIndex={0} aria-label={`Bảng ${table.name}`}>
                <table className="w-full min-w-[720px] border-collapse text-left">
                  <thead className="bg-raised">
                    <tr className="h-[52px]">
                      <th scope="col" className="w-10 pl-4">
                        <input type="checkbox" checked={allChecked} onChange={toggleAll} aria-label="Chọn tất cả dòng" className="size-4 accent-(--yellow)" />
                      </th>
                      <th scope="col" className="w-[112px] px-3 font-normal">
                        <span className="type-micro block text-soft">ID</span>
                        <span className="type-code block text-dim">uuid</span>
                      </th>
                      {columns.map((c) => (
                        <th key={c.name} scope="col" className="px-3 font-normal">
                          <span className="type-micro block text-soft">{c.label ?? c.name}</span>
                          <span className="type-code block text-dim">{c.type}</span>
                        </th>
                      ))}
                      <th scope="col" className="w-[76px] pr-4">
                        <span className="sr-only">Thao tác</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr
                        key={r.id}
                        className={`h-14 border-t border-line-subtle transition-colors ${selected.has(r.id) ? "bg-(--blue-muted)" : "bg-bg hover:bg-surface"}`}
                      >
                        <td className="pl-4">
                          <input
                            type="checkbox"
                            checked={selected.has(r.id)}
                            onChange={() => toggleOne(r.id)}
                            aria-label={`Chọn dòng ${shortId(r.id)}`}
                            className="size-4 accent-(--yellow)"
                          />
                        </td>
                        <td className="type-code px-3 whitespace-nowrap text-dim">{shortId(r.id)}</td>
                        {columns.map((c) => (
                          <td key={c.name} className="max-w-[260px] px-3">
                            <Cell field={c} row={r} onToggle={(v) => void toggleBool(r, c.name, v)} />
                          </td>
                        ))}
                        <td className="pr-4">
                          <span className="flex justify-end gap-0.5">
                            <button
                              type="button"
                              onClick={() => setEditing({ row: r })}
                              aria-label={`Sửa dòng ${shortId(r.id)}`}
                              className="flex rounded-md p-2 text-soft transition-colors hover:bg-surface-hover hover:text-fg"
                            >
                              <PencilIcon size={16} />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleting([r])}
                              aria-label={`Xoá dòng ${shortId(r.id)}`}
                              className="flex rounded-md p-2 text-danger transition-colors hover:bg-danger/10"
                            >
                              <TrashIcon size={16} />
                            </button>
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="type-micro text-dim">
                  {offset + 1}–{offset + rows.length}
                  {total !== null && ` trên ${total}`}
                  {fields.some((f) => f.name === "updated_at") && " · sắp theo updated_at ↓"}
                </p>
                <div className="flex gap-2">
                  <Button variant="secondary" size="s" disabled={cursors.length === 1} onClick={() => setCursors((c) => c.slice(0, -1))}>
                    Trước
                  </Button>
                  <Button
                    variant="secondary"
                    size="s"
                    disabled={!page.next_cursor}
                    onClick={() => page.next_cursor && setCursors((c) => [...c, page.next_cursor])}
                  >
                    Sau
                  </Button>
                </div>
              </div>

              <p className="type-body-s hidden flex-wrap items-baseline gap-x-4 gap-y-1 text-dim md:flex">
                <span className="type-micro">Kiểu cột:</span>
                {KIND_LEGEND.map((k) => (
                  <span key={k.kind}>
                    <span className="type-code text-soft">{k.kind}</span> = {k.text}
                  </span>
                ))}
              </p>
            </>
          )}
        </section>
      </div>

      {/* Mobile: the main action sticks to the bottom (Figma 74:1900). */}
      {table && (
        <div className="sticky bottom-4 z-20 md:hidden">
          <Button className="w-full" icon={<PlusIcon size={16} />} onClick={() => setEditing({ row: null })}>
            Thêm dòng
          </Button>
        </div>
      )}

      <Sheet open={editing !== null} onClose={() => setEditing(null)} label={editing?.row ? "Sửa dòng" : "Thêm dòng"} variant="responsive">
        {editing && table && (
          <RowDrawer
            table={table}
            row={editing.row}
            rows={page?.items ?? []}
            onClose={() => setEditing(null)}
            onSave={(record) => save(editing.row, record)}
            onDelete={async () => {
              if (editing.row) await removeRows([editing.row]);
            }}
          />
        )}
      </Sheet>

      <Sheet open={deleting !== null} onClose={() => setDeleting(null)} label="Xoá dòng" variant="confirm">
        {deleting && (
          <div className="flex flex-col gap-3 p-6">
            <h2 className="type-h3 text-fg">Xoá {deleting.length === 1 ? `dòng ${shortId(deleting[0].id)}` : `${deleting.length} dòng`}?</h2>
            <p className="type-body-s text-soft">
              Xoá khỏi bảng <span className="type-code">{tableName}</span>. Thao tác được ghi vào audit log và không hoàn tác được.
            </p>
            <div className="mt-3 flex justify-end gap-3">
              <Button variant="ghost" onClick={() => setDeleting(null)} autoFocus>
                Huỷ
              </Button>
              <Button variant="danger" onClick={() => void removeRows(deleting)}>
                Xoá
              </Button>
            </div>
          </div>
        )}
      </Sheet>

      <Toast message={toast} onDone={() => setToast(null)} />
    </>
  );
}

/** Figma "icon/filter" (funnel). */
function FilterIcon() {
  return (
    <svg width={16} height={16} viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth={1.2} strokeLinejoin="round" aria-hidden="true">
      <path d="M2.25 3h13.5l-5.25 6.2v4.55L7.5 15V9.2L2.25 3z" />
    </svg>
  );
}
