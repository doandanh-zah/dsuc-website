import { useId, type SelectHTMLAttributes } from "react";
import { ChevronDownIcon } from "./icons";

/** Figma "Field" type Select: native <select> styled like Field, with a chevron. */
export function SelectField({
  label,
  options,
  placeholder,
  error,
  className = "",
  ...select
}: {
  label: string;
  options: readonly { value: string; label: string }[];
  placeholder?: string;
  error?: string;
} & SelectHTMLAttributes<HTMLSelectElement>) {
  const id = useId();
  return (
    <div className={`flex w-full flex-col gap-2 ${className}`}>
      <label htmlFor={id} className="type-label-s text-soft">
        {label}
      </label>
      <div className="relative">
        <select
          id={id}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-note` : undefined}
          className={`type-body-m h-[46px] w-full appearance-none [-webkit-appearance:none] [-moz-appearance:none] bg-none rounded-md border bg-raised pr-10 pl-[14px] text-fg outline-none focus-visible:border-accent focus-visible:shadow-[0_0_0_2px_#02040b,0_0_0_4px_var(--yellow)] ${
            error ? "border-danger" : "border-line"
          }`}
          {...select}
        >
          {placeholder !== undefined && <option value="">{placeholder}</option>}
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <ChevronDownIcon size={20} className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-soft" />
      </div>
      {error && (
        <p id={`${id}-note`} className="type-body-s text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
