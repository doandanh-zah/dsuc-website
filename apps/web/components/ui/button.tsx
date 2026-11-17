import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode } from "react";

// Figma component "Button": 6px corners, uppercase mono label.
// Primary = DSUC yellow with glow (main CTA, at most one per screen); Secondary = graphite with a hairline border.

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
export type ButtonSize = "m" | "s";

const base =
  "inline-flex items-center justify-center gap-2 rounded-sm whitespace-nowrap select-none " +
  "transition-[background-color,border-color,color,box-shadow] duration-150 " +
  "disabled:cursor-not-allowed aria-disabled:cursor-not-allowed";

const sizes: Record<ButtonSize, string> = {
  m: "type-label px-6 py-[14px]",
  s: "type-micro px-4 py-2",
};

const variants: Record<ButtonVariant, string> = {
  primary:
    "bg-accent text-on-accent shadow-glow-yellow border border-transparent " +
    "hover:bg-accent-hover hover:shadow-glow-yellow-hover " +
    "disabled:bg-graphite disabled:text-disabled disabled:shadow-none",
  secondary:
    "border border-line bg-graphite text-fg " +
    "hover:border-accent hover:bg-surface hover:text-accent hover:shadow-glow-blue-s " +
    "disabled:border-line-subtle disabled:bg-transparent disabled:text-disabled disabled:shadow-none",
  ghost: "border border-transparent text-soft hover:bg-surface-hover hover:text-fg disabled:text-disabled disabled:bg-transparent",
  danger:
    "border border-danger/50 bg-danger/10 text-danger hover:border-danger hover:bg-danger/20 " +
    "disabled:border-line-subtle disabled:bg-transparent disabled:text-disabled",
};

export function buttonClass(variant: ButtonVariant = "primary", size: ButtonSize = "m", className = ""): string {
  return `${base} ${sizes[size]} ${variants[variant]} ${className}`.trim();
}

type Common = { variant?: ButtonVariant; size?: ButtonSize; icon?: ReactNode; children: ReactNode };

export function Button({
  variant,
  size,
  icon,
  className,
  children,
  type = "button",
  ...rest
}: Common & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type={type} className={buttonClass(variant, size, className)} {...rest}>
      {children}
      {icon}
    </button>
  );
}

/** Same look on a link. Pass `target` / `rel` for links that leave the site. */
export function ButtonLink({
  variant,
  size,
  icon,
  className,
  children,
  ...rest
}: Common & AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) {
  return (
    <a className={buttonClass(variant, size, className)} {...rest}>
      {children}
      {icon}
    </a>
  );
}
