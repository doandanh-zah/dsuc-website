import { useId, type InputHTMLAttributes } from "react";

/**
 * Labelled text input (Figma "Field"): the label is always shown, the control is 46px
 * tall, and an error replaces the helper line in words, not by colour alone.
 */
export function Field({
  label,
  helper,
  error,
  className = "",
  ...input
}: {
  label: string;
  helper?: string;
  error?: string;
} & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  const note = error ?? helper;
  return (
    <div className={`flex w-full flex-col gap-2 ${className}`}>
      <label htmlFor={id} className="type-label-s text-soft">
        {label}
      </label>
      <input
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={note ? `${id}-note` : undefined}
        className={`type-body-m h-[46px] w-full rounded-md border bg-raised px-[14px] text-fg outline-none placeholder:text-disabled focus-visible:border-accent focus-visible:shadow-[0_0_0_2px_#02040b,0_0_0_4px_var(--yellow)] ${
          error ? "border-danger" : "border-line"
        }`}
        {...input}
      />
      {note && (
        <p id={`${id}-note`} className={`type-body-s ${error ? "text-danger" : "text-dim"}`}>
          {note}
        </p>
      )}
    </div>
  );
}
