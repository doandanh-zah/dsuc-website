import { useId, type SelectHTMLAttributes } from "react";
import { ChevronDownIcon } from "./icons";

/** Figma "Field" type Select: native <select> styled like Field, with a chevron. */
export function SelectField({
  label,
  options,
  placeholder,
  error,
  className = "",
  style,
  ...select
}: {
  label: string;
  options: readonly { value: string; label: string }[];
  placeholder?: string;
  error?: string;
} & SelectHTMLAttributes<HTMLSelectElement>) {
  const id = useId();
  return (
    <div className={`flex min-w-0 w-full flex-col gap-2 ${className}`}>
      <label htmlFor={id} className="type-label-s text-soft">
        {label}
      </label>
      <div className="relative min-w-0">
        <select
          id={id}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-note` : undefined}
          style={{
            appearance: "none",
            WebkitAppearance: "none",
            MozAppearance: "none",
            backgroundImage: "none",
            ...style,
          }}
          className={`select-clean type-body-m min-h-[44px] h-[46px] min-w-0 w-full truncate whitespace-nowrap appearance-none bg-none rounded-md border bg-raised pr-10 pl-[14px] text-fg outline-none focus-visible:border-accent focus-visible:shadow-[0_0_0_2px_#02040b,0_0_0_4px_var(--yellow)] ${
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
