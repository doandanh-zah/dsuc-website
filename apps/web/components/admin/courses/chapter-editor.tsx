"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { KindIcon, KindTag, VisibilityTag } from "@/components/admin/courses/course-badges";
import { useDragDrop, type DropTarget } from "@/components/admin/courses/use-drag-drop";
import { RowMenu } from "@/components/admin/users/row-menu";
import { Button } from "@/components/ui/button";
import { ChevronDownIcon, ChevronRightIcon, FlagIcon, GripIcon, PencilIcon, PlusIcon, TrashIcon } from "@/components/ui/icons";
import { Sheet } from "@/components/ui/sheet";
import { Toggle } from "@/components/ui/toggle";
import type { LessonKind } from "@/lib/academy/catalog";
import {
  MAX_TITLE_LENGTH,
  lessonNumbers,
  moveItem,
  moveLesson,
  newChapter,
  newLesson,
  stepSlot,
  type DraftChapter,
  type DraftLesson,
  type LessonSlot,
} from "@/lib/admin/courses";

const ACCEPTS = { lesson: ["lesson", "chapter-end"], chapter: ["chapter"] };

const KIND_OPTIONS: { value: LessonKind; label: string }[] = [
  { value: "video", label: "Video" },
  { value: "reading", label: "Đọc" },
  { value: "slide", label: "Slide" },
  { value: "quiz", label: "Quiz" },
  { value: "test", label: "Bài test chương" },
];

const grip = "flex touch-none rounded-sm text-dim hover:text-fg";

function slotOf(chapters: DraftChapter[], lessonId: string): LessonSlot | null {
  for (let c = 0; c < chapters.length; c++) {
    const index = chapters[c].lessons.findIndex((l) => l.id === lessonId);
    if (index !== -1) return { chapter: c, index };
  }
  return null;
}

/**
 * Figma 98:4196 "Chương và bài": chapters with their lessons. Drag the ⋮⋮ grip (or focus it and use
 * the arrow keys) to reorder chapters, or lessons inside and across chapters. Lesson numbers follow the
 * order. Each lesson has a switch: off = learners do not see it ("Nháp").
 * `renderTitle` lets the caller turn a lesson title into a link to its editor.
 */
export function ChapterEditor({
  chapters,
  onChange,
  renderLessonTitle,
}: {
  chapters: DraftChapter[];
  onChange: (next: DraftChapter[]) => void;
  renderLessonTitle?: (lesson: DraftLesson, label: string) => ReactNode;
}) {
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [adding, setAdding] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<{ chapter: DraftChapter } | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const grips = useRef(new Map<string, HTMLButtonElement>());
  const refocus = useRef<string | null>(null);
  const numbers = lessonNumbers(chapters);

  useEffect(() => {
    if (!refocus.current) return;
    grips.current.get(refocus.current)?.focus();
    refocus.current = null;
  });

  const lessonLabel = (l: DraftLesson) => `${l.kind === "test" ? "" : `${numbers.get(l.id)} `}${l.title || "Bài chưa có tên"}`;

  const moveLessonTo = (lessonId: string, to: LessonSlot) => {
    const from = slotOf(chapters, lessonId);
    if (!from) return;
    const next = moveLesson(chapters, from, to);
    onChange(next);
    const at = slotOf(next, lessonId)!;
    setAnnouncement(`Đã chuyển bài tới chương ${at.chapter + 1}, vị trí ${at.index + 1}.`);
  };

  const { drag, start } = useDragDrop(ACCEPTS, (key, target: DropTarget) => {
    const [group, dragId] = key.split(/:(.+)/);
    const [targetGroup, targetId] = target.key.split(/:(.+)/);
    if (group === "chapter") {
      const from = chapters.findIndex((c) => c.id === dragId);
      let to = chapters.findIndex((c) => c.id === targetId) + (target.after ? 1 : 0);
      if (to > from) to -= 1;
      if (from !== to) {
        onChange(moveItem(chapters, from, to));
        setAnnouncement(`Đã chuyển chương tới vị trí ${to + 1}.`);
      }
      return;
    }
    if (targetGroup === "chapter-end") {
      const c = chapters.findIndex((ch) => ch.id === targetId);
      moveLessonTo(dragId, { chapter: c, index: chapters[c].lessons.length });
      return;
    }
    const slot = slotOf(chapters, targetId);
    if (slot) moveLessonTo(dragId, { chapter: slot.chapter, index: slot.index + (target.after ? 1 : 0) });
  });

  const onLessonKey = (e: KeyboardEvent, lessonId: string) => {
    const dir = e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : null;
    if (!dir) return;
    e.preventDefault();
    const from = slotOf(chapters, lessonId);
    const to = from && stepSlot(chapters, from, dir);
    if (!to) return;
    refocus.current = `lesson:${lessonId}`;
    moveLessonTo(lessonId, to);
  };

  const onChapterKey = (e: KeyboardEvent, index: number) => {
    const to = e.key === "ArrowUp" ? index - 1 : e.key === "ArrowDown" ? index + 1 : null;
    if (to === null) return;
    e.preventDefault();
    if (to < 0 || to >= chapters.length) return;
    refocus.current = `chapter:${chapters[index].id}`;
    onChange(moveItem(chapters, index, to));
    setAnnouncement(`Đã chuyển chương tới vị trí ${to + 1}.`);
  };

  const updateChapter = (chapterId: string, patch: (c: DraftChapter) => DraftChapter) =>
    onChange(chapters.map((c) => (c.id === chapterId ? patch(c) : c)));
  const updateLesson = (lessonId: string, patch: Partial<DraftLesson>) =>
    onChange(chapters.map((c) => ({ ...c, lessons: c.lessons.map((l) => (l.id === lessonId ? { ...l, ...patch } : l)) })));
  const removeLesson = (lessonId: string) => onChange(chapters.map((c) => ({ ...c, lessons: c.lessons.filter((l) => l.id !== lessonId) })));

  const toggleCollapsed = (chapterId: string) =>
    setCollapsed((s) => {
      const next = new Set(s);
      if (next.has(chapterId)) next.delete(chapterId);
      else next.add(chapterId);
      return next;
    });

  const setGrip = (key: string) => (el: HTMLButtonElement | null) => {
    if (el) grips.current.set(key, el);
    else grips.current.delete(key);
  };

  return (
    <div className="flex flex-col gap-4">
      {chapters.length === 0 && (
        <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-line px-6 py-10 text-center">
          <p className="type-body-m font-semibold text-fg">Khoá chưa có chương nào</p>
          <p className="type-body-s text-soft">Thêm chương đầu tiên rồi thêm bài vào chương.</p>
        </div>
      )}

      {chapters.map((ch, ci) => {
        const chapterKey = `chapter:${ch.id}`;
        const isCollapsed = collapsed.has(ch.id);
        const over = drag?.over?.key === chapterKey ? drag.over : null;
        const hasTest = ch.lessons.some((l) => l.kind === "test");
        return (
          <section
            key={ch.id}
            aria-label={`Chương ${ci + 1}${ch.title ? ` · ${ch.title}` : ""}`}
            className={`relative rounded-lg border bg-raised ${drag?.key === chapterKey ? "border-accent opacity-70" : "border-line-subtle"}`}
          >
            {over && <span aria-hidden="true" className={`absolute inset-x-2 h-[2px] bg-accent ${over.after ? "-bottom-[9px]" : "-top-[9px]"}`} />}
            <div data-drop={chapterKey} className="flex items-center gap-2 px-3 py-3 md:px-4">
              <button
                ref={setGrip(chapterKey)}
                type="button"
                aria-label={`Đổi thứ tự chương ${ci + 1}: kéo, hoặc dùng phím mũi tên lên và xuống`}
                onPointerDown={(e) => start(e, chapterKey)}
                onKeyDown={(e) => onChapterKey(e, ci)}
                className={`${grip} cursor-grab`}
              >
                <GripIcon size={16} />
              </button>
              <button
                type="button"
                onClick={() => toggleCollapsed(ch.id)}
                aria-expanded={!isCollapsed}
                aria-label={isCollapsed ? `Mở chương ${ci + 1}` : `Thu gọn chương ${ci + 1}`}
                className="flex rounded-sm text-soft hover:text-fg"
              >
                {isCollapsed ? <ChevronRightIcon size={16} /> : <ChevronDownIcon size={16} />}
              </button>
              {renaming === chapterKey ? (
                <InlineTitle
                  label={`Tên chương ${ci + 1}`}
                  value={ch.title}
                  onDone={(title) => {
                    setRenaming(null);
                    if (title !== null) updateChapter(ch.id, (c) => ({ ...c, title }));
                  }}
                />
              ) : (
                <h3 className="type-body-m min-w-0 flex-1 font-semibold text-fg">
                  Chương {ci + 1} · {ch.title || <span className="text-dim">Chưa có tên</span>}
                </h3>
              )}
              <span className="type-micro shrink-0 text-dim max-md:hidden">{ch.lessons.length} bài</span>
              <RowMenu
                label={`Thao tác cho chương ${ci + 1}`}
                items={[
                  { label: "Đổi tên chương", icon: <PencilIcon size={16} />, onSelect: () => setRenaming(chapterKey) },
                  { label: "Thêm bài", icon: <PlusIcon size={16} />, onSelect: () => setAdding(ch.id) },
                  {
                    label: "Xoá chương",
                    icon: <TrashIcon size={16} />,
                    danger: true,
                    onSelect: () => (ch.lessons.length ? setDeleting({ chapter: ch }) : onChange(chapters.filter((c) => c.id !== ch.id))),
                  },
                ]}
              />
            </div>

            {!isCollapsed && (
              <>
                <ul>
                  {ch.lessons.map((l) => {
                    const lessonKey = `lesson:${l.id}`;
                    const lessonOver = drag?.over?.key === lessonKey ? drag.over : null;
                    const label = lessonLabel(l);
                    return (
                      <li
                        key={l.id}
                        data-drop={lessonKey}
                        className={`relative flex min-h-11 items-center gap-2 border-t px-3 py-2 md:gap-3 md:px-4 ${
                          drag?.key === lessonKey ? "border-accent bg-surface-selected shadow-[inset_0_0_0_1px_var(--yellow)]" : "border-line-subtle"
                        }`}
                      >
                        {lessonOver && (
                          <span aria-hidden="true" className={`absolute inset-x-4 z-10 h-[2px] bg-accent ${lessonOver.after ? "-bottom-px" : "-top-px"}`} />
                        )}
                        <button
                          ref={setGrip(lessonKey)}
                          type="button"
                          aria-label={`Đổi thứ tự bài ${label}: kéo, hoặc dùng phím mũi tên lên và xuống`}
                          onPointerDown={(e) => start(e, lessonKey)}
                          onKeyDown={(e) => onLessonKey(e, l.id)}
                          className={`${grip} cursor-grab`}
                        >
                          <GripIcon size={16} />
                        </button>
                        <KindIcon kind={l.kind} />
                        {renaming === lessonKey ? (
                          <InlineTitle
                            label={`Tên bài ${label}`}
                            value={l.title}
                            onDone={(title) => {
                              setRenaming(null);
                              if (title !== null) updateLesson(l.id, { title });
                            }}
                          />
                        ) : (
                          <span className="type-body-s min-w-0 flex-1 text-fg">
                            {l.kind !== "test" && <span className="mr-1">{numbers.get(l.id)}</span>}
                            {renderLessonTitle ? renderLessonTitle(l, label) : l.title || <span className="text-dim">Bài chưa có tên</span>}
                            {l.kind === "test" && l.question_count ? <span className="text-soft"> · {l.question_count} câu</span> : null}
                          </span>
                        )}
                        <span className="max-md:hidden">
                          <KindTag kind={l.kind} />
                        </span>
                        <span className={l.visible ? "max-md:hidden" : ""}>
                          <VisibilityTag visible={l.visible} />
                        </span>
                        <Toggle
                          checked={l.visible}
                          onChange={(visible) => updateLesson(l.id, { visible })}
                          label={<span className="sr-only">Hiện bài {label} với học viên</span>}
                          className="gap-0 max-md:hidden"
                        />
                        <RowMenu
                          label={`Thao tác cho bài ${label}`}
                          items={[
                            { label: "Đổi tên bài", icon: <PencilIcon size={16} />, onSelect: () => setRenaming(lessonKey) },
                            {
                              label: l.visible ? "Ẩn với học viên" : "Hiện với học viên",
                              icon: <FlagIcon size={16} />,
                              onSelect: () => updateLesson(l.id, { visible: !l.visible }),
                            },
                            { label: "Xoá bài", icon: <TrashIcon size={16} />, danger: true, onSelect: () => removeLesson(l.id) },
                          ]}
                        />
                      </li>
                    );
                  })}
                </ul>
                <div data-drop={`chapter-end:${ch.id}`} className="relative border-t border-line-subtle px-3 py-2 md:px-4">
                  {drag?.over?.key === `chapter-end:${ch.id}` && <span aria-hidden="true" className="absolute inset-x-4 -top-px h-[2px] bg-accent" />}
                  {adding === ch.id ? (
                    <AddLessonForm
                      hasTest={hasTest}
                      onCancel={() => setAdding(null)}
                      onAdd={(kind, title) => {
                        setAdding(null);
                        updateChapter(ch.id, (c) => ({ ...c, lessons: [...c.lessons, newLesson(kind, title)] }));
                        setAnnouncement(`Đã thêm bài “${title}” vào chương ${ci + 1}. Bài mới đang ẩn.`);
                      }}
                    />
                  ) : (
                    <button type="button" onClick={() => setAdding(ch.id)} className="type-body-s flex items-center gap-2 rounded-sm py-1 text-soft hover:text-fg">
                      <PlusIcon size={16} />
                      Thêm bài
                    </button>
                  )}
                </div>
              </>
            )}
          </section>
        );
      })}

      <div className="flex flex-wrap items-center gap-3">
        <Button
          variant="secondary"
          size="s"
          icon={<PlusIcon size={16} />}
          className="max-md:w-full"
          onClick={() => {
            const chapter = newChapter(`Chương mới`);
            onChange([...chapters, chapter]);
            setRenaming(`chapter:${chapter.id}`);
          }}
        >
          Thêm chương
        </Button>
        <Button
          variant="ghost"
          size="s"
          icon={<FlagIcon size={16} />}
          className="max-md:w-full"
          onClick={() => {
            const chapter = { ...newChapter("Bài test cuối khoá"), lessons: [newLesson("test", "Bài test cuối khoá")] };
            onChange([...chapters, chapter]);
            setAnnouncement("Đã thêm chương “Bài test cuối khoá”. Bài test mới đang ẩn.");
          }}
        >
          Thêm bài test khoá
        </Button>
      </div>

      <p aria-live="polite" className="sr-only">
        {announcement}
      </p>

      <Sheet open={deleting !== null} onClose={() => setDeleting(null)} label="Xoá chương" variant="confirm">
        {deleting && (
          <div className="flex flex-col gap-3 p-6">
            <h2 className="type-h3 text-fg">Xoá chương?</h2>
            <p className="type-body-s text-soft">
              “{deleting.chapter.title || "Chương chưa có tên"}” và {deleting.chapter.lessons.length} bài trong đó sẽ bị xoá khỏi bản nháp. Học viên vẫn
              thấy bản đã xuất bản cho tới khi bạn xuất bản lại.
            </p>
            <div className="mt-3 flex justify-end gap-3">
              <Button variant="ghost" onClick={() => setDeleting(null)} autoFocus>
                Huỷ
              </Button>
              <Button
                variant="danger"
                onClick={() => {
                  const id = deleting.chapter.id;
                  setDeleting(null);
                  onChange(chapters.filter((c) => c.id !== id));
                }}
              >
                Xoá chương
              </Button>
            </div>
          </div>
        )}
      </Sheet>
    </div>
  );
}

/** A title turned into an input: Enter or leaving the field keeps it, Esc cancels (onDone(null)). */
function InlineTitle({ label, value, onDone }: { label: string; value: string; onDone: (title: string | null) => void }) {
  const [text, setText] = useState(value);
  const done = useRef(false);
  const finish = (v: string | null) => {
    if (done.current) return;
    done.current = true;
    onDone(v === null ? null : v.trim().slice(0, MAX_TITLE_LENGTH));
  };
  return (
    <input
      aria-label={label}
      autoFocus
      value={text}
      maxLength={MAX_TITLE_LENGTH}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => finish(text)}
      onKeyDown={(e) => {
        if (e.key === "Enter") finish(text);
        if (e.key === "Escape") finish(null);
      }}
      className="type-body-s h-8 min-w-0 flex-1 rounded-sm border border-accent bg-bg px-2 text-fg outline-none"
    />
  );
}

function AddLessonForm({ hasTest, onAdd, onCancel }: { hasTest: boolean; onAdd: (kind: LessonKind, title: string) => void; onCancel: () => void }) {
  const [kind, setKind] = useState<LessonKind>("video");
  const [title, setTitle] = useState("");
  const options = KIND_OPTIONS.filter((o) => o.value !== "test" || !hasTest);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (title.trim()) onAdd(kind, title.trim());
      }}
      className="flex flex-wrap items-center gap-2 py-1"
    >
      <label className="sr-only" htmlFor="new-lesson-kind">
        Loại bài
      </label>
      <select
        id="new-lesson-kind"
        value={kind}
        onChange={(e) => setKind(e.target.value as LessonKind)}
        className="type-body-s h-9 rounded-sm border border-line bg-bg px-2 text-fg outline-none focus-visible:border-accent"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <label className="sr-only" htmlFor="new-lesson-title">
        Tên bài
      </label>
      <input
        id="new-lesson-title"
        autoFocus
        value={title}
        maxLength={MAX_TITLE_LENGTH}
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => e.key === "Escape" && onCancel()}
        placeholder="Tên bài"
        className="type-body-s h-9 min-w-[160px] flex-1 rounded-sm border border-line bg-bg px-2 text-fg outline-none placeholder:text-dim focus-visible:border-accent"
      />
      <Button type="submit" size="s" disabled={!title.trim()}>
        Thêm
      </Button>
      <Button variant="ghost" size="s" onClick={onCancel}>
        Huỷ
      </Button>
    </form>
  );
}
