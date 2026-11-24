"use client";

import { useId, useState, type KeyboardEvent } from "react";
import { CloseIcon } from "@/components/ui/icons";
import { useLocale } from "@/lib/i18n";
import { getProfileCopy } from "@/lib/i18n/profile";
import { SKILLS_MAX, addSkill } from "@/lib/profile/profile";

/** Figma "Kỹ năng" (51:1196): chips; Enter (or comma) adds, × removes, Backspace on empty removes the last. */
export function SkillsInput({
  value,
  onChange,
  error,
}: {
  value: string[];
  onChange: (skills: string[]) => void;
  error?: string;
}) {
  const { locale } = useLocale();
  const copy = getProfileCopy(locale).skills;
  const id = useId();
  const [draft, setDraft] = useState("");
  const full = value.length >= SKILLS_MAX;

  const commit = () => {
    const next = addSkill(value, draft);
    if (next !== value) onChange(next);
    setDraft("");
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault();
      commit();
    } else if (e.key === "Backspace" && draft === "" && value.length > 0) {
      onChange(value.slice(0, -1));
    }
  };

  const note = error ?? copy.helper(value.length, SKILLS_MAX);

  return (
    <div className="flex w-full flex-col gap-2">
      <label htmlFor={id} className="type-label-s text-soft">
        {copy.label}
      </label>
      <div
        className={`flex min-h-[46px] flex-wrap items-center gap-2 rounded-md border bg-raised px-3 py-[10px] focus-within:border-accent focus-within:shadow-[0_0_0_2px_#02040b,0_0_0_4px_var(--yellow)] ${
          error ? "border-danger" : "border-line"
        }`}
      >
        <ul aria-label={copy.addedAria} className="contents">
          {value.map((skill) => (
            <li
              key={skill}
              className="type-label-s flex items-center gap-1.5 rounded-sm border border-line-subtle bg-surface-hover px-2 py-1 text-fg"
            >
              {skill}
              <button
                type="button"
                onClick={() => onChange(value.filter((s) => s !== skill))}
                aria-label={copy.removeAria(skill)}
                className="flex rounded-sm text-soft hover:text-danger"
              >
                <CloseIcon size={14} />
              </button>
            </li>
          ))}
        </ul>
        <input
          id={id}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onKeyDown}
          onBlur={() => draft.trim() && commit()}
          disabled={full}
          maxLength={40}
          placeholder={full ? copy.fullPlaceholder(SKILLS_MAX) : copy.addPlaceholder}
          aria-describedby={`${id}-note`}
          aria-invalid={error ? true : undefined}
          className="type-body-s min-w-[120px] flex-1 bg-transparent text-fg outline-none placeholder:text-dim disabled:cursor-not-allowed"
        />
      </div>
      <p id={`${id}-note`} className={`type-body-s ${error ? "text-danger" : "text-dim"}`}>
        {note}
      </p>
    </div>
  );
}
