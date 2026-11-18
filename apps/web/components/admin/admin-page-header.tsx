import type { ReactNode } from "react";
import { ChevronRightIcon } from "@/components/ui/icons";

/** Breadcrumb, title, one-line description and an optional action on the right. */
export function AdminPageHeader({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <>
      {/* Below 1024px the "Chọn mục" row of the shell names the screen (Figma mobile frames). */}
      <p className="type-micro hidden items-center gap-2 text-dim lg:flex">
        Admin
        <ChevronRightIcon size={14} />
        <span className="text-soft">{title}</span>
      </p>
      <div className={`flex flex-wrap items-end justify-between gap-4 ${action ? "" : "max-lg:contents"}`}>
        <div className="flex min-w-0 flex-col gap-2">
          <h1 className="type-h2 text-fg max-lg:sr-only">{title}</h1>
          {description && <p className="type-body-s text-soft max-lg:hidden">{description}</p>}
        </div>
        {action}
      </div>
    </>
  );
}

/** Placeholder for admin screens that are not built yet. */
export function AdminComingSoon({ title }: { title: string }) {
  return (
    <>
      <AdminPageHeader title={title} />
      <div className="flex flex-col items-center gap-3 rounded-lg border border-line-subtle bg-raised px-6 py-16 text-center">
        <p className="type-h3 text-fg">Sắp có</p>
        <p className="type-body-s max-w-[420px] text-soft">Màn này đang được xây dựng. Hiện chưa có chức năng nào ở đây.</p>
      </div>
    </>
  );
}
