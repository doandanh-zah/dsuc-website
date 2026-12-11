"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { AvatarUpload } from "@/components/profile/avatar-upload";
import { NftAvatarEditor } from "@/components/profile/nft-avatar-editor";
import { ProjectsEditor } from "@/components/profile/projects-editor";
import { SkillsInput } from "@/components/profile/skills-input";
import { WalletLine } from "@/components/profile/wallet-line";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { ArrowLeftIcon, CheckIcon } from "@/components/ui/icons";
import { SelectField } from "@/components/ui/select-field";
import { TextareaField } from "@/components/ui/textarea-field";
import { Toggle } from "@/components/ui/toggle";
import { apiFetch, ApiError } from "@/lib/api/client";
import type { Me } from "@/lib/api/types";
import { useMe } from "@/lib/api/use-me";
import { useSession } from "@/lib/auth/session";
import { useLocale } from "@/lib/i18n";
import { getProfileCopy } from "@/lib/i18n/profile";
import { publicDepartmentOptions } from "@/lib/profile/public-departments";
import { usePublicDepartments } from "@/lib/profile/use-public-departments";
import {
  BIO_MAX,
  SOCIAL_FIELDS,
  formFromMe,
  isDirty,
  patchBody,
  validateProfile,
  profileErrorField,
  type ProfileErrors,
  type ProfileForm,
} from "@/lib/profile/profile";

function Group({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-5 rounded-xl border border-line-subtle bg-surface p-5 md:p-7">
      <div className="flex flex-col gap-1">
        <h2 className="type-h4 text-fg">{title}</h2>
        {note && <p className="type-body-s text-soft">{note}</p>}
      </div>
      {children}
    </section>
  );
}

/** Warns before the tab closes or an in-app link is followed while there are unsaved changes. */
function useLeaveGuard(active: boolean, message: string) {
  useEffect(() => {
    if (!active) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a[href]");
      if (!a || a.getAttribute("target") === "_blank") return;
      const url = new URL((a as HTMLAnchorElement).href, location.href);
      if (url.origin !== location.origin || url.pathname === location.pathname) return;
      if (!window.confirm(message)) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      document.removeEventListener("click", onClick, true);
    };
  }, [active, message]);
}

function EditForm({ me }: { me: Me }) {
  const { locale } = useLocale();
  const copy = getProfileCopy(locale).edit;
  const router = useRouter();
  const departments = usePublicDepartments();
  const { refresh } = useMe();
  const session = useSession();
  const initial = useMemo(() => formFromMe(me), [me]);
  const [form, setForm] = useState<ProfileForm>(initial);
  const [touched, setTouched] = useState(false);
  const [serverErrors, setServerErrors] = useState<ProfileErrors>({});
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const formRef = useRef<HTMLDivElement>(null);
  const validate = () => validateProfile(form, departments.departments, initial.department);

  const dirty = isDirty(form, initial);
  const errors: ProfileErrors = { ...validate(), ...serverErrors };
  const errorCount = Object.values(errors).filter(Boolean).length;
  const shown = (key: keyof ProfileErrors) => (touched || serverErrors[key] ? errors[key] : undefined);
  useLeaveGuard(dirty && !saving, copy.leaveMessage);

  const set = <K extends keyof ProfileForm>(key: K, value: ProfileForm[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    setServerErrors((errors) => {
      const next = { ...errors };
      if (key === "socials") {
        delete next.socials;
        for (const { key: social } of SOCIAL_FIELDS) {
          if ((value as ProfileForm["socials"])[social] !== form.socials[social]) delete next[social];
        }
      } else delete next[key as keyof ProfileErrors];
      return next;
    });
  };

  const cancel = () => {
    if (dirty && !window.confirm(copy.leaveMessage)) return;
    router.push("/profile");
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setTouched(true);
    setSaveError(null);
    if (Object.keys(validate()).length > 0 || Object.values(serverErrors).some(Boolean)) {
      requestAnimationFrame(() => formRef.current?.querySelector<HTMLElement>("[aria-invalid='true']")?.focus());
      return;
    }
    setSaving(true);
    try {
      const body = patchBody(form);
      // An unchanged department may have been removed while the form was open.
      if (form.department === initial.department) delete body.department;
      await apiFetch<Me>("/me", { method: "PATCH", body: JSON.stringify(body) });
      refresh();
      router.push("/profile?saved=1");
    } catch (err) {
      setSaving(false);
      const field = err instanceof ApiError && [409, 422].includes(err.status) ? profileErrorField(err.code, "field" in err && typeof err.field === "string" ? err.field : null) : null;
      if (field && err instanceof ApiError) {
        setServerErrors({ [field]: err.message });
        requestAnimationFrame(() => formRef.current?.querySelector<HTMLElement>("[aria-invalid='true']")?.focus());
      } else {
        setSaveError(err instanceof Error && err.message ? err.message : copy.saveFailedFallback);
      }
    }
  };

  const bioLength = [...form.bio].length;
  const status = saving
    ? copy.saving
    : dirty
      ? copy.unsavedChanges(touched ? errorCount : 0)
      : copy.noChanges;

  return (
    <div ref={formRef} className="flex flex-col">
      <div className="mx-auto flex w-full max-w-[800px] flex-col gap-6 px-4 pt-8 pb-12 md:gap-10 md:px-0 md:pt-10">
        <div className="flex flex-col gap-6 md:gap-10">
          <Link href="/profile" className="type-micro inline-flex w-fit items-center gap-2 text-soft hover:text-accent">
            <ArrowLeftIcon size={16} />
            {copy.backToProfile}
          </Link>
          <h1 className="type-h1 text-fg">{copy.title}</h1>
        </div>

        {/* Projects save on their own (and have their own forms), so they sit outside this form. */}
        <form id="profile-form" noValidate onSubmit={submit} className="flex flex-col gap-6 md:gap-10">
          <Group title={copy.publicInfoTitle} note={copy.publicInfoNote}>
            <div tabIndex={-1} aria-invalid={shown("avatar_url") ? true : undefined}>
              <AvatarUpload
                name={form.display_name || form.handle}
                url={form.avatar_url}
                onChange={(url) => set("avatar_url", url)}
              />
              {shown("avatar_url") && <p className="type-body-s text-danger">{shown("avatar_url")}</p>}
            </div>
            <div
              tabIndex={-1}
              aria-invalid={shown("nft_avatar_url") || shown("nft_mint") ? true : undefined}
              className="border-t border-line-subtle pt-5"
            >
              <NftAvatarEditor
                nftAvatarUrl={form.nft_avatar_url}
                nftMint={form.nft_mint}
                disabled={saving}
                error={shown("nft_avatar_url") ?? shown("nft_mint")}
                onChange={({ nft_avatar_url, nft_mint }) => {
                  setForm((f) => ({ ...f, nft_avatar_url, nft_mint }));
                  setServerErrors((errs) => {
                    const next = { ...errs };
                    delete next.nft_avatar_url;
                    delete next.nft_mint;
                    return next;
                  });
                }}
              />
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <Field
                label={copy.displayName}
                value={form.display_name}
                onChange={(e) => set("display_name", e.target.value)}
                autoComplete="name"
                error={shown("display_name")}
              />
              <Field
                label={copy.handle}
                value={form.handle}
                onChange={(e) => set("handle", e.target.value.toLowerCase())}
                autoCapitalize="none"
                spellCheck={false}
                helper={copy.handleHelper}
                error={shown("handle")}
              />
            </div>
            <SelectField
              label={copy.department}
              options={publicDepartmentOptions(departments.departments, form.department)}
              placeholder={departments.loading ? copy.deptLoading : departments.error ? copy.deptError : copy.deptUnselected}
              aria-busy={departments.loading || undefined}
              value={form.department}
              onChange={(e) => set("department", e.target.value)}
              error={shown("department")}
              className="md:w-[calc(50%-8px)]"
            />
            {departments.loading ? <p role="status" className="type-body-s text-dim">{copy.deptLoading}</p> : departments.error ? (
              <div className="flex flex-col items-start gap-2">
                <p role="alert" className="type-body-s text-danger">{departments.error}</p>
                <Button variant="secondary" size="s" onClick={departments.retry}>{copy.deptRetry}</Button>
              </div>
            ) : departments.departments?.length === 0 ? <p role="status" className="type-body-s text-dim">{copy.deptEmpty}</p> : null}
            <TextareaField
              label={copy.bio}
              value={form.bio}
              onChange={(e) => set("bio", e.target.value)}
              helper={copy.bioHelper(BIO_MAX, Math.max(0, BIO_MAX - bioLength))}
              error={errors.bio ? copy.bioCountError(errors.bio, bioLength) : undefined}
            />
            <div tabIndex={-1} aria-label={getProfileCopy(locale).skillsAria} aria-invalid={shown("skills") ? true : undefined}>
              <SkillsInput value={form.skills} onChange={(skills) => set("skills", skills)} error={shown("skills")} />
            </div>
          </Group>

          <Group title={copy.linksTitle} note={copy.linksNote}>
            <div tabIndex={-1} aria-invalid={shown("socials") ? true : undefined} className="grid gap-4 md:grid-cols-2">
              {SOCIAL_FIELDS.map(({ key, label, placeholder }) => (
                <Field
                  key={key}
                  label={label}
                  placeholder={placeholder}
                  value={form.socials[key]}
                  onChange={(e) => set("socials", { ...form.socials, [key]: e.target.value })}
                  autoCapitalize="none"
                  spellCheck={false}
                  inputMode="url"
                  error={shown(key)}
                />
              ))}
            </div>
            {shown("socials") && <p className="type-body-s text-danger">{shown("socials")}</p>}
          </Group>
        </form>

        <ProjectsEditor />

        <Group title={copy.walletTitle} note={copy.walletNote}>
          <WalletLine address={me.solana_address ?? session.solanaAddress} />
          <div tabIndex={-1} aria-invalid={shown("show_wallet") ? true : undefined}>
            <Toggle
              checked={form.show_wallet}
              onChange={(v) => set("show_wallet", v)}
              label={copy.showWalletLabel}
            />
            {shown("show_wallet") && <p className="type-body-s text-danger">{shown("show_wallet")}</p>}
          </div>
        </Group>
      </div>

      <div className="sticky bottom-0 z-30 flex flex-wrap items-center justify-end gap-3 border-t border-line-subtle bg-overlay px-4 py-3 backdrop-blur-[9px] md:px-8 md:py-4">
        <p role="status" className="type-body-s flex min-w-0 flex-1 items-center gap-2 text-soft max-md:basis-full">
          <span
            aria-hidden="true"
            className={`size-2 shrink-0 rounded-full ${dirty ? (touched && errorCount > 0 ? "bg-danger" : "bg-[var(--warning)]") : "bg-dim"}`}
          />
          {saveError ?? status}
        </p>
        <Button variant="ghost" onClick={cancel} disabled={saving} className="max-md:flex-1">
          {copy.cancel}
        </Button>
        <Button
          type="submit"
          form="profile-form"
          variant="primary"
          disabled={!dirty || saving}
          aria-busy={saving || undefined}
          icon={<CheckIcon />}
          className="max-md:flex-1"
        >
          {saving ? copy.saving : copy.saveChanges}
        </Button>
      </div>
    </div>
  );
}

/** Figma "Profile sửa" (51:1119 / 51:1280), without "Khoá" and without the wallet block (new design pending). */
export function ProfileEdit() {
  const { locale } = useLocale();
  const copy = getProfileCopy(locale);
  const { me, loading, error, refresh } = useMe();
  if (loading) {
    return (
      <div aria-busy="true" aria-label={copy.loadingAria} className="mx-auto flex w-full max-w-[800px] flex-col gap-6 px-4 pt-10 md:px-0">
        <div className="h-12 w-1/2 animate-pulse rounded bg-skeleton" />
        <div className="h-[560px] animate-pulse rounded-xl bg-skeleton" />
      </div>
    );
  }
  if (error || !me) {
    return (
      <div className="mx-auto w-full max-w-[800px] px-4 pt-10 md:px-0">
        <div className="rounded-xl border border-line-subtle bg-surface p-6">
          <h1 className="type-h4 text-fg">{copy.errorTitle}</h1>
          <p className="type-body-s mt-2 text-soft">{copy.errorFallback}</p>
          <Button variant="secondary" size="s" onClick={refresh} className="mt-4">
            {copy.retry}
          </Button>
        </div>
      </div>
    );
  }
  // Keyed by user so a different account never sees the previous form state.
  return <EditForm key={me.id} me={me} />;
}
