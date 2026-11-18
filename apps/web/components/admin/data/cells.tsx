import { Toggle } from "@/components/ui/toggle";
import { relativeTime } from "@/lib/admin/format";
import { shortId, type AdminField, type AdminRow } from "@/lib/admin/data";

/** Enum value as a small mono tag (Figma 74:1228 "track", "level"). */
export function EnumTag({ value }: { value: string }) {
  return <span className="type-code inline-flex max-w-full truncate rounded-sm border border-line bg-graphite px-2 py-0.5 text-soft">{value}</span>;
}

function relativeOrDate(iso: string): string {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return iso;
  const recent = Date.now() - t < 7 * 86_400_000;
  if (recent) return relativeTime(iso);
  const d = new Date(t);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`;
}

/** One table cell, by field kind. `onToggle` makes an editable bool switchable in place. */
export function Cell({
  field,
  row,
  onToggle,
}: {
  field: AdminField;
  row: AdminRow;
  onToggle?: (value: boolean) => void;
}) {
  const v = row[field.name];
  if (field.kind === "bool" && (v === undefined || v === null) && field.editable && onToggle) {
    return <Toggle checked={false} onChange={onToggle} label="false" ariaLabel={`${field.name} của dòng ${shortId(row.id)}`} />;
  }
  if (v === undefined || v === null || v === "") return <span className="type-body-s text-dim">—</span>;
  switch (field.kind) {
    case "bool":
      return (
        field.editable && onToggle ? (
          <Toggle checked={v === true} onChange={onToggle} label={v === true ? "true" : "false"} ariaLabel={`${field.name} của dòng ${shortId(row.id)}`} />
        ) : (
          <span className="type-body-s text-fg">{v === true ? "true" : "false"}</span>
        )
      );
    case "enum":
      return <EnumTag value={String(v)} />;
    case "uuid":
      return <span className="type-code text-dim">{shortId(String(v))}</span>;
    case "datetime":
      return (
        <time dateTime={String(v)} className="type-body-s whitespace-nowrap text-fg">
          {relativeOrDate(String(v))}
        </time>
      );
    case "json":
      return <span className="type-code truncate text-soft">{JSON.stringify(v)}</span>;
    default:
      return <span className="type-body-s block truncate text-fg">{typeof v === "object" ? JSON.stringify(v) : String(v)}</span>;
  }
}

export { relativeOrDate };
