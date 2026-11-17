"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ProjectCard } from "@/components/members/project-card";
import { buttonClass } from "@/components/ui/button";
import { PencilIcon } from "@/components/ui/icons";
import { projectsApi, type Project } from "@/lib/profile/projects";

/** Figma 49:914 "Dự án" on the user's own profile, with a link to manage them in /profile/edit. */
export function MyProjectsSection() {
  const [rows, setRows] = useState<Project[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [nonce, setNonce] = useState(0);
  const retry = useCallback(() => {
    setFailed(false);
    setNonce((n) => n + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    projectsApi.list().then(
      (list) => !cancelled && setRows(list),
      () => !cancelled && setFailed(true),
    );
    return () => {
      cancelled = true;
    };
  }, [nonce]);

  return (
    <section aria-labelledby="my-projects-title" className="flex flex-col gap-5">
      <div className="flex items-center justify-between gap-4">
        <h2 id="my-projects-title" className="type-h2 text-fg">
          Dự án
        </h2>
        <Link href="/profile/edit#du-an" className={buttonClass("ghost", "s")}>
          Quản lí dự án
          <PencilIcon size={16} />
        </Link>
      </div>
      {failed ? (
        <div className="rounded-lg border border-line-subtle bg-surface p-4">
          <p className="type-body-s text-soft">Chưa tải được dự án.</p>
          <button type="button" onClick={retry} className={buttonClass("secondary", "s", "mt-3")}>
            Thử lại
          </button>
        </div>
      ) : !rows ? (
        <div aria-busy="true" aria-label="Đang tải dự án" className="grid gap-4 sm:grid-cols-2">
          {[0, 1].map((i) => (
            <div key={i} className="h-[320px] animate-pulse rounded-xl bg-skeleton" />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <div className="rounded-lg border border-line-subtle bg-surface p-5">
          <p className="type-label-s text-fg">Bạn chưa thêm dự án nào</p>
          <p className="type-body-s mt-1 text-soft">Thêm dự án đã làm (bài tập lớn, hackathon…) để người khác biết bạn build gì.</p>
          <Link href="/profile/edit#du-an" className={buttonClass("secondary", "s", "mt-3")}>
            Thêm dự án đầu tiên
          </Link>
        </div>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2">
          {rows.map((p) => (
            <li key={p.id}>
              <ProjectCard project={p} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
