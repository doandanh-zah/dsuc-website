"use client";

import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { ProjectCover } from "@/components/members/project-cover";
import { ProjectDrawer } from "@/components/profile/project-drawer";
import { Button } from "@/components/ui/button";
import { AlertCircleIcon, CloseIcon, GripIcon, PencilIcon, PlusIcon, SearchIcon, TrashIcon } from "@/components/ui/icons";
import { Sheet } from "@/components/ui/sheet";
import { useLocale } from "@/lib/i18n";
import { getProfileCopy } from "@/lib/i18n/profile";
import {
  moveProject,
  orderPatches,
  projectMeta,
  projectsApi,
  type Project,
  type ProjectInput,
} from "@/lib/profile/projects";

const iconButton = "flex rounded-md border border-line-subtle p-2 transition-colors hover:border-line";

function errorMessage(e: unknown, fallback: string): string {
  return e instanceof Error && e.message ? e.message : fallback;
}

/**
 * Figma "nhóm/Dự án" (78:3395) and its empty state (80:3055 / 80:3071). Changes save right away
 * (separately from the profile form): add/edit in a drawer, delete after a confirm, reorder by
 * dragging the grip or by focusing it and using ↑ ↓ Home End.
 */
export function ProjectsEditor({ id = "du-an" }: { id?: string }) {
  const { locale } = useLocale();
  const profileCopy = getProfileCopy(locale);
  const copy = profileCopy.projects;
  const [rows, setRows] = useState<Project[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);
  const [editing, setEditing] = useState<{ project: Project | null } | null>(null);
  const [deleting, setDeleting] = useState<Project | null>(null);
  const [announcement, setAnnouncement] = useState("");

  useEffect(() => {
    let cancelled = false;
    projectsApi.list().then(
      (list) => {
        if (cancelled) return;
        setRows(list);
        setLoadError(null);
      },
      (e: unknown) => {
        if (!cancelled) setLoadError(errorMessage(e, copy.unknownError));
      },
    );
    return () => {
      cancelled = true;
    };
  }, [nonce, copy.unknownError]);

  const reload = useCallback(() => setNonce((n) => n + 1), []);

  /* ----- reorder ----- */
  const [drag, setDrag] = useState<{ id: string; from: number; over: number } | null>(null);
  const stopDrag = useRef<(() => void) | null>(null);
  const grips = useRef(new Map<string, HTMLButtonElement>());
  const refocus = useRef<string | null>(null);
  useEffect(() => () => stopDrag.current?.(), []);
  useEffect(() => {
    if (!refocus.current) return;
    grips.current.get(refocus.current)?.focus();
    refocus.current = null;
  });

  const commitOrder = (from: number, to: number) => {
    if (!rows || from === to) return;
    const next = moveProject(rows, from, to);
    const patches = orderPatches(rows, next);
    setRows(next);
    setAnnouncement(copy.reorderAnnounce(rows[from].title, to + 1, rows.length));
    Promise.all(patches.map((p) => projectsApi.update(p.id, { sort_order: p.sort_order }))).catch((e: unknown) => {
      setActionError(copy.reorderError(errorMessage(e, copy.unknownError)));
      reload();
    });
  };

  const onGripDown = (e: PointerEvent<HTMLButtonElement>, row: Project, index: number) => {
    if (!rows || rows.length < 2 || e.button !== 0) return;
    e.preventDefault();
    const rowEl = e.currentTarget.closest<HTMLElement>("[data-row]");
    const state = { from: index, over: index, startY: e.clientY, height: (rowEl?.offsetHeight || 74) + 12, count: rows.length };
    setDrag({ id: row.id, from: index, over: index });
    const move = (ev: globalThis.PointerEvent) => {
      const over = Math.min(state.count - 1, Math.max(0, state.from + Math.round((ev.clientY - state.startY) / state.height)));
      if (over === state.over) return;
      state.over = over;
      setDrag({ id: row.id, from: state.from, over });
    };
    const finish = (commit: boolean) => {
      stopDrag.current?.();
      setDrag(null);
      if (commit) commitOrder(state.from, state.over);
    };
    const up = () => finish(true);
    const cancel = () => finish(false);
    const key = (ev: globalThis.KeyboardEvent) => ev.key === "Escape" && finish(false);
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

  const onGripKey = (e: KeyboardEvent<HTMLButtonElement>, row: Project, index: number) => {
    if (!rows) return;
    const to =
      e.key === "ArrowUp" ? index - 1 : e.key === "ArrowDown" ? index + 1 : e.key === "Home" ? 0 : e.key === "End" ? rows.length - 1 : null;
    if (to === null) return;
    e.preventDefault();
    if (to < 0 || to >= rows.length || to === index) return;
    refocus.current = row.id;
    commitOrder(index, to);
  };

  /* ----- add / edit / delete ----- */
  const save = async (input: ProjectInput) => {
    if (!rows) return;
    const target = editing?.project;
    if (target) {
      const updated = await projectsApi.update(target.id, input);
      setRows(rows.map((r) => (r.id === target.id ? (updated ?? { ...r, ...input }) : r)));
    } else {
      const created = await projectsApi.create(input, rows.length + 1);
      if (!created) throw new Error(copy.invalidServerResponse);
      setRows([...rows, created]);
    }
    setEditing(null);
  };

  const remove = (project: Project) => {
    setDeleting(null);
    setEditing(null);
    if (!rows) return;
    const remaining = rows.filter((r) => r.id !== project.id);
    setRows(remaining);
    projectsApi
      .remove(project.id)
      .then(() => {
        const renumbered = remaining.map((r, i) => ({ ...r, sort_order: i + 1 }));
        const patches = orderPatches(remaining, renumbered);
        setRows(renumbered);
        return Promise.all(patches.map((p) => projectsApi.update(p.id, { sort_order: p.sort_order })));
      })
      .catch((e: unknown) => {
        setActionError(copy.deleteError(errorMessage(e, copy.unknownError)));
        reload();
      });
  };

  const shown = rows && drag ? moveProject(rows, drag.from, drag.over) : rows;

  return (
    <section id={id} aria-labelledby={`${id}-title`} className="flex scroll-mt-24 flex-col gap-4 rounded-xl border border-line-subtle bg-surface p-5 md:p-7">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <h2 id={`${id}-title`} className="type-h4 text-fg">
            {copy.title}
          </h2>
          {shown && shown.length > 0 && <p className="type-body-s text-soft">{copy.editorNote}</p>}
        </div>
        {shown && shown.length > 0 && (
          <Button variant="secondary" size="s" onClick={() => setEditing({ project: null })} icon={<PlusIcon size={16} />}>
            {copy.addProject}
          </Button>
        )}
      </div>

      {actionError && (
        <div role="alert" className="type-body-s flex items-start gap-3 rounded-md border border-danger/50 bg-danger/10 px-4 py-3 text-danger">
          <AlertCircleIcon className="mt-[2px]" />
          <p className="min-w-0 flex-1">{actionError}</p>
          <button type="button" onClick={() => setActionError(null)} aria-label={copy.closeNoticeAria} className="flex rounded-sm">
            <CloseIcon size={16} />
          </button>
        </div>
      )}

      {loadError ? (
        <div role="alert" className="flex flex-col items-center gap-3 rounded-lg border border-line-subtle px-6 py-10 text-center">
          <p className="type-h4 text-fg">{copy.loadError}</p>
          <p className="type-body-s text-soft">{loadError}</p>
          <Button variant="secondary" size="s" onClick={reload}>
            {profileCopy.retry}
          </Button>
        </div>
      ) : !shown ? (
        <div aria-busy="true" aria-label={copy.loadingAria} className="flex flex-col gap-3">
          {[0, 1].map((i) => (
            <div key={i} className="h-[74px] animate-pulse rounded-lg bg-skeleton" />
          ))}
        </div>
      ) : shown.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-lg border border-line-subtle px-6 py-12 text-center">
          <SearchIcon size={22} className="text-soft" />
          <p className="type-h4 text-fg">{copy.emptyEditorTitle}</p>
          <p className="type-body-s max-w-[560px] text-soft">
            {copy.emptyEditorBody}
          </p>
          <Button variant="secondary" size="s" onClick={() => setEditing({ project: null })}>
            {copy.addFirst}
          </Button>
        </div>
      ) : (
        <ul className="flex flex-col gap-3">
          {shown.map((p, index) => {
            const dragging = drag?.id === p.id;
            const meta = projectMeta(p);
            return (
              <li
                key={p.id}
                data-row
                className={`flex items-center gap-3 rounded-lg border bg-raised p-3 ${
                  dragging ? "relative z-10 border-accent shadow-glow-blue-s" : "border-line-subtle"
                }`}
              >
                <button
                  ref={(el) => {
                    if (el) grips.current.set(p.id, el);
                    else grips.current.delete(p.id);
                  }}
                  type="button"
                  aria-label={copy.reorderAria(p.title)}
                  onPointerDown={(e) => onGripDown(e, p, index)}
                  onKeyDown={(e) => onGripKey(e, p, index)}
                  className={`flex touch-none rounded-sm p-0.5 text-dim hover:text-fg ${dragging ? "cursor-grabbing text-fg" : "cursor-grab"}`}
                >
                  <GripIcon />
                </button>
                <ProjectCover src={p.image_url} title={p.title} size="thumb" className="h-12 w-[72px] shrink-0 rounded-md max-sm:hidden" />
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <p className="truncate text-[15px] leading-[1.3] font-medium text-fg">{p.title}</p>
                  {meta && <p className="type-micro truncate text-dim">{meta}</p>}
                </div>
                <button type="button" onClick={() => setEditing({ project: p })} aria-label={copy.editAria(p.title)} className={`${iconButton} text-soft hover:text-fg`}>
                  <PencilIcon size={16} />
                </button>
                <button type="button" onClick={() => setDeleting(p)} aria-label={copy.deleteAria(p.title)} className={`${iconButton} text-danger`}>
                  <TrashIcon size={16} />
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <p aria-live="polite" className="sr-only">
        {announcement}
      </p>

      <Sheet
        open={editing !== null}
        onClose={() => setEditing(null)}
        label={editing?.project ? copy.editProject : copy.addProject}
        variant="responsive"
      >
        {editing && (
          <ProjectDrawer
            project={editing.project}
            onClose={() => setEditing(null)}
            onSave={save}
            onDelete={() => editing.project && setDeleting(editing.project)}
          />
        )}
      </Sheet>

      <Sheet open={deleting !== null} onClose={() => setDeleting(null)} label={copy.deleteProject} variant="confirm">
        {deleting && (
          <div className="flex flex-col gap-3 p-6">
            <h2 className="type-h3 text-fg">{copy.deleteConfirmTitle}</h2>
            <p className="type-body-s text-soft">{copy.deleteConfirmBody(deleting.title)}</p>
            <div className="mt-3 flex justify-end gap-3">
              <Button variant="ghost" onClick={() => setDeleting(null)} autoFocus>
                {copy.cancelBtn}
              </Button>
              <Button variant="danger" onClick={() => remove(deleting)} icon={<TrashIcon />}>
                {copy.deleteProject}
              </Button>
            </div>
          </div>
        )}
      </Sheet>
    </section>
  );
}
