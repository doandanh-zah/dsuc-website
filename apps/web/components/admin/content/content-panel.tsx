"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import type { AdminList } from "@/components/admin/content/use-admin-list";
import { Button } from "@/components/ui/button";
import { AlertCircleIcon, CloseIcon, GripIcon, PencilIcon, PlusIcon, SparkleIcon, TrashIcon } from "@/components/ui/icons";
import { Sheet } from "@/components/ui/sheet";
import { Toggle } from "@/components/ui/toggle";
import { moveRow, statusLine } from "@/lib/api/admin-content";

type Row = { id: string; sort_order: number; visible: boolean };

export type Column<T> = {
  header: string;
  /** Tailwind width classes for the column, e.g. "w-[120px] shrink-0" or "min-w-0 flex-1". */
  width: string;
  cell: (row: T) => ReactNode;
};

export type DrawerProps<T, I> = {
  /** The row being edited, or null when adding. */
  row: T | null;
  rows: T[];
  onClose: () => void;
  onSave: (input: I) => Promise<void>;
};

type Copy = {
  /** "số liệu" / "đối tác" */
  noun: string;
  emptyTitle: string;
  emptyText: string;
};

const iconButton = "flex rounded-md p-2 transition-colors hover:bg-surface-hover";

/**
 * One tab of the homepage content screen: status line, add button, a table whose rows
 * can be dragged (or moved with the arrow keys) to reorder, visibility switches, edit
 * in a drawer and delete behind a confirmation. Covers loading, empty and error states.
 */
export function ContentPanel<T extends Row, I>({
  id,
  labelledBy,
  list,
  copy,
  columns,
  rowLabel,
  visibleLimit,
  whyCannotShow,
  Drawer,
}: {
  id: string;
  labelledBy: string;
  list: AdminList<T, I>;
  copy: Copy;
  columns: Column<T>[];
  rowLabel: (row: T) => string;
  visibleLimit?: number;
  /** A reason the row may not be switched on, or null. */
  whyCannotShow?: (row: T, rows: T[]) => string | null;
  Drawer: (props: DrawerProps<T, I>) => ReactNode;
}) {
  const { rows } = list;
  const [editing, setEditing] = useState<{ row: T | null } | null>(null);
  const [deleting, setDeleting] = useState<T | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");

  /* ----- reorder: drag the grip, or focus it and use the arrow keys ----- */
  const [drag, setDrag] = useState<{ id: string; from: number; over: number } | null>(null);
  const dragRef = useRef<{ from: number; over: number; startY: number; rowHeight: number; count: number } | null>(null);
  const stopDrag = useRef<(() => void) | null>(null);
  const grips = useRef(new Map<string, HTMLButtonElement>());
  const refocus = useRef<string | null>(null);

  useEffect(() => () => stopDrag.current?.(), []);

  // A moved row is re-inserted in the DOM and loses focus: give it back.
  useEffect(() => {
    if (!refocus.current) return;
    grips.current.get(refocus.current)?.focus();
    refocus.current = null;
  });

  const shown = rows && drag ? moveRow(rows, drag.from, drag.over) : rows;

  const announceMove = (row: T, to: number, count: number) =>
    setAnnouncement(`Đã chuyển ${rowLabel(row)} tới vị trí ${to + 1} trên ${count}.`);

  const onGripDown = (e: PointerEvent<HTMLButtonElement>, row: T, index: number) => {
    if (!rows || rows.length < 2 || e.button !== 0) return;
    e.preventDefault();
    const rowEl = e.currentTarget.closest<HTMLElement>("[data-row]");
    const state = { from: index, over: index, startY: e.clientY, rowHeight: rowEl?.offsetHeight || 60, count: rows.length };
    dragRef.current = state;
    setDrag({ id: row.id, from: index, over: index });

    const move = (ev: globalThis.PointerEvent) => {
      const over = Math.min(state.count - 1, Math.max(0, state.from + Math.round((ev.clientY - state.startY) / state.rowHeight)));
      if (over === state.over) return;
      state.over = over;
      setDrag({ id: row.id, from: state.from, over });
    };
    const finish = (commit: boolean) => {
      stopDrag.current?.();
      setDrag(null);
      dragRef.current = null;
      if (commit && state.over !== state.from) {
        list.reorder(state.from, state.over);
        announceMove(row, state.over, state.count);
      }
    };
    const up = () => finish(true);
    const cancel = () => finish(false);
    const key = (ev: globalThis.KeyboardEvent) => {
      if (ev.key === "Escape") finish(false);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("keydown", key);
    stopDrag.current = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("keydown", key);
      stopDrag.current = null;
    };
  };

  const onGripKey = (e: KeyboardEvent<HTMLButtonElement>, row: T, index: number) => {
    if (!rows) return;
    const to = e.key === "ArrowUp" ? index - 1 : e.key === "ArrowDown" ? index + 1 : e.key === "Home" ? 0 : e.key === "End" ? rows.length - 1 : null;
    if (to === null) return;
    e.preventDefault();
    if (to < 0 || to >= rows.length || to === index) return;
    refocus.current = row.id;
    list.reorder(index, to);
    announceMove(row, to, rows.length);
  };

  /* ----- visibility ----- */
  const onToggle = (row: T, visible: boolean) => {
    const reason = visible && rows ? (whyCannotShow?.(row, rows) ?? null) : null;
    if (reason) return setNotice(reason);
    setNotice(null);
    list.patch(row.id, { visible } as unknown as Partial<I>);
  };

  const status = statusLine(rows ?? [], visibleLimit);
  const alert = list.actionError ?? notice;
  const dismissAlert = () => {
    list.clearActionError();
    setNotice(null);
  };

  return (
    <section id={id} role="tabpanel" aria-labelledby={labelledBy} className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="type-body-s flex items-center gap-2 text-soft">
          <span aria-hidden="true" className={`size-2 rounded-full ${status.live ? "bg-success" : "bg-dim"}`} />
          {rows ? status.text : "Đang tải…"}
        </p>
        <Button size="s" onClick={() => setEditing({ row: null })} disabled={!rows} icon={<PlusIcon size={16} />}>
          Thêm {copy.noun}
        </Button>
      </div>

      {alert && (
        <div role="alert" className="type-body-s flex items-start gap-3 rounded-md border border-danger/50 bg-danger/10 px-4 py-3 text-danger">
          <AlertCircleIcon className="mt-[2px]" />
          <p className="min-w-0 flex-1">{alert}</p>
          <button type="button" onClick={dismissAlert} aria-label="Đóng thông báo" className="flex rounded-sm">
            <CloseIcon size={16} />
          </button>
        </div>
      )}

      {list.loadError ? (
        <div role="alert" className="flex flex-col items-center gap-3 rounded-lg border border-line-subtle bg-raised px-6 py-14 text-center">
          <AlertCircleIcon size={24} className="text-danger" />
          <p className="type-body-l font-semibold text-fg">Không tải được danh sách {copy.noun}</p>
          <p className="type-body-s max-w-[520px] text-soft">{list.loadError}</p>
          <Button variant="secondary" size="s" onClick={list.reload}>
            Thử lại
          </Button>
        </div>
      ) : !shown ? (
        <div aria-busy="true" aria-label="Đang tải" className="overflow-hidden rounded-lg border border-line-subtle">
          <div className="h-11 bg-raised" />
          {[0, 1, 2].map((i) => (
            <div key={i} className="flex h-[60px] items-center gap-4 border-t border-line-subtle px-4">
              <div className="h-3 w-1/2 animate-pulse rounded-full bg-surface-selected" />
            </div>
          ))}
        </div>
      ) : shown.length === 0 ? (
        <div className="flex flex-col items-center gap-4 rounded-lg border border-line-subtle bg-raised px-6 py-14 text-center">
          <SparkleIcon size={24} className="text-dim" />
          <p className="type-body-l font-semibold text-fg">{copy.emptyTitle}</p>
          <p className="type-body-s max-w-[640px] text-soft">{copy.emptyText}</p>
          <Button variant="secondary" size="s" onClick={() => setEditing({ row: null })}>
            Thêm {copy.noun} đầu tiên
          </Button>
        </div>
      ) : (
        <>
          <div className="overflow-x-auto rounded-lg border border-line-subtle">
            <div role="table" aria-label={`Danh sách ${copy.noun}`} className="min-w-[860px]">
              <div role="row" className="type-micro flex h-11 items-center gap-4 bg-raised px-4 text-dim">
                <span role="columnheader" className="w-5 shrink-0">
                  <span className="sr-only">Kéo để đổi thứ tự</span>
                </span>
                <span role="columnheader" className="w-16 shrink-0">
                  Thứ tự
                </span>
                {columns.map((column) => (
                  <span key={column.header} role="columnheader" className={column.width}>
                    {column.header}
                  </span>
                ))}
                <span role="columnheader" className="w-[110px] shrink-0">
                  Hiện
                </span>
                <span role="columnheader" className="w-24 shrink-0">
                  <span className="sr-only">Thao tác</span>
                </span>
              </div>

              {shown.map((row, index) => {
                const dragging = drag?.id === row.id;
                const label = rowLabel(row);
                return (
                  <div
                    key={row.id}
                    role="row"
                    data-row
                    className={`flex h-[60px] items-center gap-4 border-t border-line-subtle px-4 ${
                      dragging ? "relative z-10 bg-surface-selected shadow-glow-blue-s" : index % 2 ? "bg-surface" : "bg-bg"
                    }`}
                  >
                    <span role="cell" className="flex w-5 shrink-0">
                      <button
                        ref={(el) => {
                          if (el) grips.current.set(row.id, el);
                          else grips.current.delete(row.id);
                        }}
                        type="button"
                        aria-label={`Đổi thứ tự ${label}: kéo, hoặc dùng phím mũi tên lên và xuống`}
                        onPointerDown={(e) => onGripDown(e, row, index)}
                        onKeyDown={(e) => onGripKey(e, row, index)}
                        className={`flex touch-none rounded-sm text-dim hover:text-fg ${dragging ? "cursor-grabbing text-fg" : "cursor-grab"}`}
                      >
                        <GripIcon size={20} />
                      </button>
                    </span>
                    <span role="cell" className="type-body-s w-16 shrink-0 text-fg">
                      {index + 1}
                    </span>
                    {columns.map((column) => (
                      <span key={column.header} role="cell" className={`${column.width} flex items-center`}>
                        {column.cell(row)}
                      </span>
                    ))}
                    <span role="cell" className="flex w-[110px] shrink-0">
                      <Toggle checked={row.visible} onChange={(v) => onToggle(row, v)} label={row.visible ? "Hiện" : "Ẩn"} />
                    </span>
                    <span role="cell" className="flex w-24 shrink-0 items-center justify-end gap-[10px]">
                      <button type="button" onClick={() => setEditing({ row })} aria-label={`Sửa ${label}`} className={`${iconButton} text-soft`}>
                        <PencilIcon />
                      </button>
                      <button type="button" onClick={() => setDeleting(row)} aria-label={`Xoá ${label}`} className={`${iconButton} text-danger`}>
                        <TrashIcon />
                      </button>
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
          <p className="type-body-s flex items-center gap-2 text-dim">
            <GripIcon size={16} />
            Kéo để đổi thứ tự. Thứ tự lưu ngay, có ghi vào Audit log.
          </p>
        </>
      )}

      <p aria-live="polite" className="sr-only">
        {announcement}
      </p>

      <Sheet
        open={editing !== null}
        onClose={() => setEditing(null)}
        label={editing?.row ? `Sửa ${copy.noun}` : `Thêm ${copy.noun}`}
      >
        {editing && rows && (
          <Drawer
            row={editing.row}
            rows={rows}
            onClose={() => setEditing(null)}
            onSave={async (input) => {
              if (editing.row) await list.update(editing.row.id, input);
              else await list.create(input);
              setEditing(null);
            }}
          />
        )}
      </Sheet>

      <Sheet open={deleting !== null} onClose={() => setDeleting(null)} label={`Xoá ${copy.noun}`} variant="confirm">
        {deleting && (
          <div className="flex flex-col gap-3 p-6">
            <h2 className="type-h3 text-fg">Xoá {copy.noun}?</h2>
            <p className="type-body-s text-soft">
              “{rowLabel(deleting)}” sẽ bị xoá và không còn trên trang chủ. Không hoàn tác được.
            </p>
            <div className="mt-3 flex justify-end gap-3">
              <Button variant="ghost" onClick={() => setDeleting(null)} autoFocus>
                Huỷ
              </Button>
              <Button
                variant="danger"
                onClick={() => {
                  const row = deleting;
                  setDeleting(null);
                  void list.remove(row.id);
                }}
              >
                Xoá
              </Button>
            </div>
          </div>
        )}
      </Sheet>
    </section>
  );
}
