import { BookOpenIcon, CodeIcon, FileTextIcon, FlagIcon, LockIcon, PlayIcon, SlidesIcon, type IconProps } from "@/components/ui/icons";
import type { LessonKind } from "@/lib/academy/catalog";
import { COURSE_STATUS_LABELS, type CourseStatus, type CourseVisibility } from "@/lib/admin/courses";

// Figma 98:3862 / 98:4196: status pill (green published, grey draft, amber hidden), blue track tag,
// kind tag and icon per lesson.

const STATUS_STYLES: Record<CourseStatus, string> = {
  published: "bg-success/12 text-(--success-text)",
  draft: "bg-surface-hover text-soft",
  hidden: "bg-(--warning-bg) text-(--warning)",
};

export function StatusBadge({ status, className = "" }: { status: CourseStatus; className?: string }) {
  return (
    <span className={`type-micro inline-flex shrink-0 items-center rounded-sm px-2 py-1 whitespace-nowrap ${STATUS_STYLES[status]} ${className}`}>
      {COURSE_STATUS_LABELS[status]}
    </span>
  );
}

export function TrackBadge({ title }: { title: string }) {
  return (
    <span className="type-micro inline-flex shrink-0 items-center rounded-sm bg-(--blue-muted) px-2 py-1 whitespace-nowrap text-(--role-member)">
      {title}
    </span>
  );
}

export const KIND_TAGS: Record<LessonKind, string> = {
  video: "Video",
  reading: "Đọc",
  slide: "Slide",
  quiz: "Quiz",
  test: "Test",
};

const KIND_ICONS: Record<LessonKind, (p: IconProps) => React.ReactNode> = {
  video: PlayIcon,
  reading: FileTextIcon,
  slide: SlidesIcon,
  quiz: CodeIcon,
  test: FlagIcon,
};

export function KindIcon({ kind, className = "" }: { kind: LessonKind; className?: string }) {
  const Icon = KIND_ICONS[kind] ?? BookOpenIcon;
  return <Icon size={16} className={`shrink-0 text-(--role-member) ${className}`} />;
}

export function KindTag({ kind }: { kind: LessonKind }) {
  return (
    <span className="type-micro inline-flex shrink-0 items-center rounded-sm bg-(--blue-muted) px-2 py-1 text-(--role-member)">
      {KIND_TAGS[kind]}
    </span>
  );
}

/** Subtle badge shown on member-only courses in Admin. */
export function AccessBadge({ visibility, className = "" }: { visibility?: CourseVisibility; className?: string }) {
  if (visibility !== "member_only") return null;
  return (
    <span
      className={`type-micro inline-flex shrink-0 items-center gap-1 rounded-sm bg-(--warning-bg) px-2 py-1 whitespace-nowrap text-(--warning) ${className}`}
    >
      <LockIcon size={12} />
      Member &amp; Mentor
    </span>
  );
}

/** "Hiện" (green) / "Nháp" (grey) next to a lesson's switch. */
export function VisibilityTag({ visible }: { visible: boolean }) {
  return (
    <span
      className={`type-micro inline-flex shrink-0 items-center rounded-sm px-2 py-1 ${visible ? "bg-success/12 text-(--success-text)" : "bg-surface-hover text-soft"}`}
    >
      {visible ? "Hiện" : "Nháp"}
    </span>
  );
}
