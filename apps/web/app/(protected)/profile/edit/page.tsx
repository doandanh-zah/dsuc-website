import type { Metadata } from "next";
import { ProfileEdit } from "@/components/profile/profile-edit-form";
import { AppHeader } from "@/components/site/app-header";

// Rendered only after the client-side auth guard resolves, so it cannot be validated as instant.
export const instant = false;

export const metadata: Metadata = { title: "Sửa hồ sơ" };

export default function Page() {
  return (
    <>
      <AppHeader />
      <main className="relative isolate flex flex-1 flex-col overflow-x-clip">
        <div
          aria-hidden="true"
          className="halo top-[-160px] left-1/2 -z-10 -translate-x-1/2"
          style={{ width: "calc(600px + 600 * var(--fluid))", height: "calc(400px + 200 * var(--fluid))" }}
        />
        <ProfileEdit />
      </main>
    </>
  );
}
