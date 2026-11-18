"use client";

import { useState, type KeyboardEvent } from "react";
import { DrawerFrame, saveErrorMessage } from "@/components/admin/content/drawer-frame";
import { useDragDrop } from "@/components/admin/courses/use-drag-drop";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { GripIcon, PencilIcon, PlusIcon, TrashIcon } from "@/components/ui/icons";
import { Sheet } from "@/components/ui/sheet";
import { TextareaField } from "@/components/ui/textarea-field";
import { moveItem, titleError, type AdminTrack, type TrackInput } from "@/lib/admin/courses";

const ACCEPTS = { track: ["track"] };

/**
 * Figma 98:3862 "Track": the tracks as tiles in Academy order. Drag a tile (or focus its grip and
 * use the arrow keys) to reorder; the order is saved at once. The pencil opens a drawer to rename
 * or delete; "Thêm track" adds one.
 */
export function TrackPanel({
  tracks,
  onReorder,
  onCreate,
  onUpdate,
  onDelete,
}: {
  tracks: AdminTrack[];
  onReorder: (keys: string[]) => Promise<void>;
  onCreate: (input: TrackInput) => Promise<void>;
  onUpdate: (key: string, input: TrackInput) => Promise<void>;
  onDelete: (key: string) => Promise<void>;
}) {
  const [editing, setEditing] = useState<{ track: AdminTrack | null } | null>(null);
  const [announcement, setAnnouncement] = useState("");

  const reorder = (from: number, to: number) => {
    if (from === to) return;
    const next = moveItem(tracks, from, to);
    setAnnouncement(`Đã chuyển ${tracks[from].title} tới vị trí ${to + 1} trên ${tracks.length}.`);
    void onReorder(next.map((t) => t.key));
  };

  const { drag, start } = useDragDrop(ACCEPTS, (key, target) => {
    const from = tracks.findIndex((t) => `track:${t.key}` === key);
    let to = tracks.findIndex((t) => `track:${t.key}` === target.key) + (target.after ? 1 : 0);
    if (to > from) to -= 1;
    reorder(from, to);
  });

  const onKey = (e: KeyboardEvent, index: number) => {
    const to = e.key === "ArrowUp" || e.key === "ArrowLeft" ? index - 1 : e.key === "ArrowDown" || e.key === "ArrowRight" ? index + 1 : null;
    if (to === null) return;
    e.preventDefault();
    if (to >= 0 && to < tracks.length) reorder(index, to);
  };

  return (
    <section id="track" aria-labelledby="track-title" className="flex scroll-mt-24 flex-col gap-4 rounded-lg border border-line-subtle bg-raised p-4 md:p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="track-title" className="type-h4 text-fg">
          Track
        </h2>
        <p className="type-micro text-dim">Kéo để đổi thứ tự hiển thị trên trang Academy</p>
      </div>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {tracks.map((t, i) => {
          const key = `track:${t.key}`;
          const over = drag?.over?.key === key ? drag.over : null;
          return (
            <li
              key={t.key}
              data-drop={key}
              data-drop-axis="x"
              className={`relative flex items-center gap-3 rounded-md border bg-bg px-3 py-3 ${
                drag?.key === key ? "border-accent opacity-60" : "border-line-subtle"
              }`}
            >
              {over && (
                <span aria-hidden="true" className={`absolute inset-y-1 w-[2px] bg-accent ${over.after ? "-right-[7px]" : "-left-[7px]"}`} />
              )}
              <button
                type="button"
                aria-label={`Đổi thứ tự ${t.title}: kéo, hoặc dùng phím mũi tên`}
                onPointerDown={(e) => start(e, key)}
                onKeyDown={(e) => onKey(e, i)}
                className="flex cursor-grab touch-none rounded-sm text-dim hover:text-fg"
              >
                <GripIcon size={16} />
              </button>
              <span className="type-body-s min-w-0 flex-1 truncate text-fg">{t.title}</span>
              <span className="type-micro shrink-0 text-dim">{t.course_count} khoá</span>
              <button
                type="button"
                onClick={() => setEditing({ track: t })}
                aria-label={`Sửa track ${t.title}`}
                className="flex rounded-md p-1 text-soft transition-colors hover:bg-surface-hover hover:text-fg"
              >
                <PencilIcon size={16} />
              </button>
            </li>
          );
        })}
        <li>
          <button
            type="button"
            onClick={() => setEditing({ track: null })}
            className="type-label-s flex h-full min-h-12 w-full items-center justify-center gap-2 rounded-md border border-dashed border-line px-3 py-3 text-soft transition-colors hover:border-accent hover:text-accent"
          >
            <PlusIcon size={16} />
            Thêm track
          </button>
        </li>
      </ul>
      <p aria-live="polite" className="sr-only">
        {announcement}
      </p>

      <Sheet open={editing !== null} onClose={() => setEditing(null)} label={editing?.track ? "Sửa track" : "Thêm track"}>
        {editing && (
          <TrackDrawer
            track={editing.track}
            onClose={() => setEditing(null)}
            onSave={async (input) => {
              if (editing.track) await onUpdate(editing.track.key, input);
              else await onCreate(input);
              setEditing(null);
            }}
            onDelete={
              editing.track
                ? async () => {
                    await onDelete(editing.track!.key);
                    setEditing(null);
                  }
                : null
            }
          />
        )}
      </Sheet>
    </section>
  );
}

function TrackDrawer({
  track,
  onClose,
  onSave,
  onDelete,
}: {
  track: AdminTrack | null;
  onClose: () => void;
  onSave: (input: TrackInput) => Promise<void>;
  onDelete: (() => Promise<void>) | null;
}) {
  const [title, setTitle] = useState(track?.title ?? "");
  const [description, setDescription] = useState(track?.description ?? "");
  const [touched, setTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const titleProblem = titleError(title);

  const submit = async () => {
    setTouched(true);
    if (titleProblem) return;
    setSaving(true);
    setError(null);
    try {
      await onSave({ title: title.trim(), description: description.trim() || null });
    } catch (e) {
      setError(saveErrorMessage(e));
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!onDelete) return;
    setSaving(true);
    setError(null);
    try {
      await onDelete();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không xoá được.");
      setSaving(false);
    }
  };

  return (
    <DrawerFrame title={track ? "Sửa track" : "Thêm track"} onClose={onClose} onSubmit={submit} saving={saving} error={error}>
      <Field label="Tên track" value={title} onChange={(e) => setTitle(e.target.value)} error={touched ? (titleProblem ?? undefined) : undefined} maxLength={120} />
      <TextareaField label="Mô tả ngắn" value={description} onChange={(e) => setDescription(e.target.value)} rows={3} maxLength={200} helper="Hiện dưới tên track trên trang Academy." />
      {track && onDelete && (
        <div className="flex flex-col items-start gap-2 border-t border-line-subtle pt-5">
          <p className="type-body-s text-soft">
            {track.course_count > 0 ? `Track có ${track.course_count} khoá. Chuyển các khoá sang track khác trước khi xoá.` : "Track chưa có khoá nào."}
          </p>
          <Button variant="danger" size="s" onClick={() => void remove()} disabled={saving || track.course_count > 0} icon={<TrashIcon size={16} />}>
            Xoá track
          </Button>
        </div>
      )}
    </DrawerFrame>
  );
}
