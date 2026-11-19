"use client";

import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { AlertCircleIcon, ChevronDownIcon, CloseIcon, SearchIcon, UserIcon } from "@/components/ui/icons";
import { TextareaField } from "@/components/ui/textarea-field";
import { AWARD_LIMITS, badgeAwardsApi, validateNote, validateRecipients, type BadgeHolder } from "@/lib/admin/badge-awards";
import type { AdminBadge } from "@/lib/admin/badges";
import { fold } from "@/lib/members/directory";
import { personContact, personName, type AdminPerson } from "@/lib/admin/parse";
import { adminUsersApi } from "@/lib/admin/users";
import { apiFetch } from "@/lib/api/client";
import { ApiError } from "@/lib/api/errors";
import { ROLE_LABELS } from "@/lib/members/labels";
import type { Role } from "@/lib/api/types";
import { BadgeMedallion, BadgeModeTag } from "./badge-medallion";

const awardsApi = badgeAwardsApi(apiFetch);
const usersApi = adminUsersApi(apiFetch);

export type AwardMode = "award" | "revoke";

type Candidate = { person: AdminPerson; role: Role | null; awardId?: string };

const SUGGESTIONS = 8;

function message(e: unknown): string {
  return e instanceof ApiError || e instanceof Error ? e.message : "Lỗi không rõ.";
}

/**
 * Figma "Trao huy hiệu" / "Thu hồi huy hiệu" (117:4183, 117:4382; sheet 117:4584): pick people,
 * a badge and a required note (or reason), then award or revoke for all of them at once.
 */
export function AwardDrawer({
  badges,
  initialMode = "award",
  initialBadgeId,
  onClose,
  onDone,
}: {
  badges: AdminBadge[];
  initialMode?: AwardMode;
  initialBadgeId?: string;
  onClose: () => void;
  /** Called after a successful write with the toast text. */
  onDone: (toast: string) => void;
}) {
  const [mode, setMode] = useState<AwardMode>(initialMode);
  const choices = useMemo(
    () => badges.filter((b) => (mode === "award" ? !b.hidden : b.holders_count > 0)),
    [badges, mode],
  );
  const [badgeId, setBadgeId] = useState<string>(() => {
    const first = badges.find((b) => b.id === initialBadgeId && (initialMode === "award" ? !b.hidden : b.holders_count > 0));
    return first?.id ?? badges.find((b) => (initialMode === "award" ? !b.hidden && b.mode === "manual" : b.holders_count > 0))?.id ?? "";
  });
  const badge = choices.find((b) => b.id === badgeId) ?? null;
  const [selected, setSelected] = useState<Candidate[]>([]);
  const [note, setNote] = useState(() => (initialMode === "award" ? (badges.find((b) => b.id === badgeId)?.default_note ?? "") : ""));
  const [holders, setHolders] = useState<{ badgeId: string; rows: BadgeHolder[] } | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Holders of the chosen badge: "Đã có" when awarding, the people to pick from when revoking.
  useEffect(() => {
    if (!badgeId) return;
    let alive = true;
    awardsApi.holders(badgeId).then(
      (rows) => alive && setHolders({ badgeId, rows }),
      () => alive && setHolders({ badgeId, rows: [] }),
    );
    return () => {
      alive = false;
    };
  }, [badgeId]);
  const currentHolders = holders?.badgeId === badgeId ? holders.rows : null;

  const switchMode = (next: AwardMode) => {
    if (next === mode) return;
    setMode(next);
    setSelected([]);
    setSubmitted(false);
    setError(null);
    const keep = badges.find((b) => b.id === badgeId && (next === "award" ? !b.hidden : b.holders_count > 0));
    const nextBadge = keep ?? badges.find((b) => (next === "award" ? !b.hidden : b.holders_count > 0));
    setBadgeId(nextBadge?.id ?? "");
    setNote(next === "award" ? (nextBadge?.default_note ?? "") : "");
  };

  const pickBadge = (id: string) => {
    setBadgeId(id);
    if (mode === "revoke") setSelected([]);
    const b = badges.find((x) => x.id === id);
    if (mode === "award" && b?.default_note && !note.trim()) setNote(b.default_note);
  };

  const noteError = validateNote(note, mode);
  const peopleError = validateRecipients(selected.length);
  const badgeError = badge ? undefined : mode === "award" ? "Chọn huy hiệu." : "Chưa có huy hiệu nào có người giữ.";

  const submit = async () => {
    if (saving) return;
    setSubmitted(true);
    setError(null);
    if (noteError || peopleError || badgeError || !badge) return;
    setSaving(true);
    try {
      if (mode === "award") {
        const result = await awardsApi.award(badge.id, selected.map((c) => c.person.id), note);
        const done = result.awarded.length;
        const skipped = result.skipped.length;
        onDone(
          done === 0
            ? `Không trao thêm: ${skipped} người đã có “${badge.name}”.`
            : `Đã trao “${badge.name}” cho ${done} người${skipped ? ` (${skipped} người đã có từ trước)` : ""}.`,
        );
      } else {
        const failed: string[] = [];
        let done = 0;
        for (const c of selected) {
          if (!c.awardId) continue;
          try {
            await awardsApi.revoke(c.awardId, note);
            done += 1;
          } catch (e) {
            failed.push(`${personName(c.person)}: ${message(e)}`);
          }
        }
        if (failed.length > 0 && done === 0) throw new Error(failed.join("; "));
        onDone(`Đã thu hồi “${badge.name}” của ${done} người${failed.length ? `; lỗi: ${failed.join("; ")}` : ""}.`);
      }
    } catch (e) {
      setError(
        e instanceof ApiError && e.code === "badge_hidden" ? "Huy hiệu đang ẩn: không trao thêm được." : `Không ${mode === "award" ? "trao" : "thu hồi"} được: ${message(e)}`,
      );
      setSaving(false);
    }
  };

  const heldIds = useMemo(() => new Set((currentHolders ?? []).map((h) => h.user.id)), [currentHolders]);
  const title = mode === "award" ? "Trao huy hiệu" : "Thu hồi huy hiệu";
  const count = selected.length;

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
      className="flex h-full flex-col gap-5 overflow-y-auto p-5 md:p-7"
    >
      <div className="flex items-center justify-between gap-4">
        <h2 className="type-h3 text-fg">{title}</h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="Đóng"
          className="flex rounded-md border border-line-subtle p-2 text-soft transition-colors hover:border-line hover:text-fg"
        >
          <CloseIcon />
        </button>
      </div>

      <div role="radiogroup" aria-label="Thao tác" className="grid grid-cols-2 gap-1 rounded-md border border-line-subtle bg-bg p-1">
        {(["award", "revoke"] as const).map((m) => {
          const active = mode === m;
          return (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={active}
              tabIndex={active ? 0 : -1}
              onClick={() => switchMode(m)}
              onKeyDown={(e) => {
                if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) {
                  e.preventDefault();
                  const next = m === "award" ? "revoke" : "award";
                  switchMode(next);
                  (e.currentTarget.parentElement?.querySelector(`[data-award-mode="${next}"]`) as HTMLElement | null)?.focus();
                }
              }}
              data-award-mode={m}
              className={`type-label-s flex items-center justify-center gap-2 rounded-sm px-3 py-2 transition-colors ${
                active ? "bg-surface-selected text-fg shadow-[inset_0_0_0_1px_var(--line)]" : "text-soft hover:text-fg"
              }`}
            >
              <UserIcon size={16} className={active ? "text-accent" : ""} />
              {m === "award" ? "Trao" : "Thu hồi"}
            </button>
          );
        })}
      </div>

      <RecipientPicker
        mode={mode}
        holders={currentHolders}
        heldIds={heldIds}
        selected={selected}
        error={submitted ? peopleError : undefined}
        onAdd={(c) => setSelected((s) => (s.some((x) => x.person.id === c.person.id) ? s : [...s, c]))}
        onRemove={(id) => setSelected((s) => s.filter((x) => x.person.id !== id))}
      />

      <BadgeSelect badges={choices} value={badgeId} onChange={pickBadge} error={submitted ? badgeError : undefined} />

      <TextareaField
        label={mode === "award" ? "Ghi chú (bắt buộc)" : "Lý do thu hồi (bắt buộc)"}
        value={note}
        maxLength={AWARD_LIMITS.note + 20}
        error={submitted ? noteError : undefined}
        helper={mode === "award" ? "Ghi chú lưu trong lịch sử, người nhận xem được" : "Lý do lưu trong lịch sử và audit log"}
        onChange={(e) => setNote(e.target.value)}
      />

      {mode === "revoke" && count > 0 && badge && (
        <div role="note" className="flex items-start gap-3 rounded-lg border border-danger/50 bg-danger/10 p-4">
          <AlertCircleIcon className="mt-0.5 shrink-0 text-danger" />
          <p className="type-body-s text-fg">
            Huy hiệu bị gỡ khỏi hồ sơ của {count} người.
            {badge.mode === "auto" && " Huy hiệu tự động có thể được trao lại nếu điều kiện vẫn đúng."}
          </p>
        </div>
      )}

      <div className="min-h-2 flex-1" />
      {error && (
        <p role="alert" className="type-body-s text-danger">
          {error}
        </p>
      )}
      <div className="flex items-center justify-end gap-3 max-md:justify-between">
        <Button variant="ghost" onClick={onClose}>
          Huỷ
        </Button>
        <Button
          type="submit"
          variant={mode === "award" ? "primary" : "danger"}
          disabled={saving}
          aria-busy={saving || undefined}
          icon={<UserIcon size={16} />}
          className="max-md:flex-1"
        >
          {saving ? "Đang lưu…" : mode === "award" ? (count ? `Trao cho ${count} người` : "Trao") : count ? `Thu hồi của ${count} người` : "Thu hồi"}
        </Button>
      </div>
    </form>
  );
}

function BadgeSelect({ badges, value, onChange, error }: { badges: AdminBadge[]; value: string; onChange: (id: string) => void; error?: string }) {
  const id = useId();
  const current = badges.find((b) => b.id === value) ?? null;
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="type-label-s text-soft">
        Huy hiệu
      </label>
      <div className={`relative flex h-[50px] items-center gap-3 rounded-md border bg-raised pr-10 pl-3 focus-within:border-accent focus-within:shadow-[0_0_0_2px_#02040b,0_0_0_4px_var(--yellow)] ${error ? "border-danger" : "border-line"}`}>
        {current && <BadgeMedallion icon={current.icon} iconUrl={current.icon_url} tone={current.tone} size={28} />}
        <span className="type-body-m min-w-0 flex-1 truncate text-fg">{current?.name ?? "Chọn huy hiệu"}</span>
        {current && <BadgeModeTag mode={current.mode} />}
        <ChevronDownIcon size={18} className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-soft" />
        {/* The native select sits on top (transparent) so keyboard and screen readers get a real select. */}
        <select
          id={id}
          value={value}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-err` : undefined}
          onChange={(e) => onChange(e.target.value)}
          className="absolute inset-0 cursor-pointer opacity-0"
        >
          {!current && <option value="">Chọn huy hiệu</option>}
          {badges.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name} · {b.mode === "auto" ? "Tự động" : "Thủ công"} · {b.holders_count} người có
            </option>
          ))}
        </select>
      </div>
      {error && (
        <p id={`${id}-err`} className="type-body-s text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

/** Search box + suggestion list (combobox) + chips of the chosen people. */
function RecipientPicker({
  mode,
  holders,
  heldIds,
  selected,
  error,
  onAdd,
  onRemove,
}: {
  mode: AwardMode;
  holders: BadgeHolder[] | null;
  heldIds: Set<string>;
  selected: Candidate[];
  error?: string;
  onAdd: (c: Candidate) => void;
  onRemove: (id: string) => void;
}) {
  const id = useId();
  const listId = `${id}-list`;
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [found, setFound] = useState<{ q: string; rows: Candidate[]; error: string | null } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Awarding: search every user (server-side, debounced). Revoking: only the badge's holders.
  useEffect(() => {
    if (mode !== "award") return;
    const q = query.trim();
    if (!q) return;
    let alive = true;
    const t = setTimeout(() => {
      usersApi.list({ q, filter: "all", cursor: null, limit: SUGGESTIONS }).then(
        (page) => alive && setFound({ q, rows: page.items.map((u) => ({ person: u, role: u.role })), error: null }),
        (e: unknown) => alive && setFound({ q, rows: [], error: message(e) }),
      );
    }, 250);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [query, mode]);

  const options: Candidate[] = useMemo(() => {
    const q = fold(query.trim());
    if (mode === "revoke") {
      return (holders ?? [])
        .filter((h) => !q || fold([h.user.display_name, h.user.handle, h.user.email].filter(Boolean).join(" ")).includes(q))
        .slice(0, SUGGESTIONS)
        .map((h) => ({ person: h.user, role: h.user.role, awardId: h.award_id }));
    }
    return q && found?.q === query.trim() ? found.rows : [];
  }, [mode, holders, query, found]);

  const isChosen = (c: Candidate) => selected.some((s) => s.person.id === c.person.id);
  const isHeld = (c: Candidate) => mode === "award" && heldIds.has(c.person.id);
  const showList = open && (options.length > 0 || (mode === "award" && query.trim() !== "" && found?.q === query.trim()));

  const choose = (c: Candidate | undefined) => {
    if (!c || isHeld(c) || isChosen(c)) return;
    onAdd(c);
    setQuery("");
    setActive(0);
    inputRef.current?.focus();
  };

  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setOpen(true);
      setActive((i) => Math.min(options.length - 1, i + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(0, i - 1));
    } else if (e.key === "Enter" && showList) {
      e.preventDefault();
      choose(options[active]);
    } else if (e.key === "Escape" && open) {
      // Close the list only; the dialog stays open.
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
    } else if (e.key === "Backspace" && !query && selected.length > 0) {
      onRemove(selected[selected.length - 1].person.id);
    }
  };

  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="type-label-s text-soft">
        {mode === "award" ? "Người nhận" : "Người đang có huy hiệu"}
      </label>
      <div
        className={`flex h-[46px] items-center gap-[10px] rounded-md border bg-raised px-[14px] focus-within:border-accent focus-within:shadow-[0_0_0_2px_#02040b,0_0_0_4px_var(--yellow)] ${
          error ? "border-danger" : "border-line"
        }`}
      >
        <SearchIcon size={16} className="text-soft" />
        <input
          ref={inputRef}
          id={id}
          role="combobox"
          aria-expanded={showList}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={showList && options[active] ? `${listId}-${active}` : undefined}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-err` : undefined}
          autoComplete="off"
          value={query}
          maxLength={80}
          placeholder={mode === "award" ? "Tìm tên, email, handle…" : "Lọc người đang có…"}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
            setActive(0);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 120)}
          onKeyDown={onKey}
          // The wrapper draws the focus ring; the global :focus-visible outline would double it.
          style={{ outline: "none" }}
          className="type-body-m min-w-0 flex-1 bg-transparent text-fg placeholder:text-dim"
          data-autofocus
        />
      </div>

      <ul id={listId} role="listbox" aria-label="Gợi ý" hidden={!showList} className="flex flex-col rounded-lg border border-line bg-raised p-1.5">
        {options.length === 0 ? (
          <li className="type-body-s px-3 py-2 text-soft">{found?.error ? `Không tìm được: ${found.error}` : "Không có ai khớp."}</li>
        ) : (
          options.map((c, i) => {
            const held = isHeld(c);
            const chosen = isChosen(c);
            return (
              <li
                key={c.person.id}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={chosen}
                aria-disabled={held || chosen || undefined}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => choose(c)}
                onMouseEnter={() => setActive(i)}
                className={`flex cursor-pointer items-center gap-3 rounded-md px-3 py-2 ${i === active ? "bg-surface-hover" : ""} ${held || chosen ? "cursor-default" : ""}`}
              >
                <Avatar name={personName(c.person)} src={c.person.avatar_url} size={32} />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="type-body-s truncate text-fg">{personName(c.person)}</span>
                  <span className="type-micro truncate text-dim">
                    {[personContact(c.person), c.role ? ROLE_LABELS[c.role] : null].filter(Boolean).join(" · ")}
                  </span>
                </span>
                {held && <Pill>Đã có</Pill>}
                {chosen && <Pill>Đã chọn</Pill>}
              </li>
            );
          })
        )}
      </ul>

      {selected.length > 0 && (
        <ul aria-label="Đã chọn" className="flex flex-wrap gap-2">
          {selected.map((c) => (
            <li key={c.person.id} className="flex items-center gap-2 rounded-full border border-blue-hover bg-(--blue-muted) py-1 pr-2 pl-1">
              <Avatar name={personName(c.person)} src={c.person.avatar_url} size={28} />
              <span className="type-label-s text-fg">{personName(c.person)}</span>
              <button
                type="button"
                onClick={() => onRemove(c.person.id)}
                aria-label={`Bỏ ${personName(c.person)}`}
                className="flex rounded-full p-1 text-soft transition-colors hover:text-fg"
              >
                <CloseIcon size={14} />
              </button>
            </li>
          ))}
        </ul>
      )}
      {error && (
        <p id={`${id}-err`} className="type-body-s text-danger">
          {error}
        </p>
      )}
      {mode === "revoke" && holders !== null && holders.length === 0 && <p className="type-body-s text-soft">Chưa ai có huy hiệu này.</p>}
    </div>
  );
}

function Pill({ children }: { children: ReactNode }) {
  return <span className="type-micro rounded-sm bg-surface-hover px-2 py-[3px] text-soft">{children}</span>;
}
