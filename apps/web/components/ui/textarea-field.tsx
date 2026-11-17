import { useId, type TextareaHTMLAttributes } from "react";

/** Figma "Field" type Textarea: same label, border and focus ring as Field, 112px tall. */
export function TextareaField({
  label,
  helper,
  error,
  className = "",
  ...textarea
}: { label: string; helper?: string; error?: string } & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const id = useId();
  const note = error ?? helper;
  return (
    <div className={`flex w-full flex-col gap-2 ${className}`}>
      <label htmlFor={id} className="type-label-s text-soft">
        {label}
      </label>
      <textarea
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={note ? `${id}-note` : undefined}
        className={`type-body-m h-[112px] w-full resize-y rounded-md border bg-raised px-[14px] py-3 text-fg outline-none placeholder:text-disabled focus-visible:border-accent focus-visible:shadow-[0_0_0_2px_#02040b,0_0_0_4px_var(--yellow)] ${
          error ? "border-danger" : "border-line"
        }`}
        {...textarea}
      />
      {note && (
        <p id={`${id}-note`} aria-live="polite" className={`type-body-s ${error ? "text-danger" : "text-dim"}`}>
          {note}
        </p>
      )}
    </div>
  );
}
