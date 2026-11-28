"use client";

import Image from "next/image";
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { AvatarUpload } from "@/components/profile/avatar-upload";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { ApiError, apiFetch } from "@/lib/api/client";
import type { Me } from "@/lib/api/types";
import { useMe, type MeState } from "@/lib/api/use-me";
import { useSession } from "@/lib/auth/session";
import { useLocale } from "@/lib/i18n";
import { getProfileCompletionCopy } from "@/lib/i18n/profile-completion";
import {
  completionForm,
  completionPatch,
  confirmsProfileCompletion,
  isProfileComplete,
  validateCompletion,
  type CompletionField,
  type CompletionForm,
  type CompletionPatch,
} from "@/lib/profile/completion";

type Flow = { account: Me; phase: "idle" | "saving" | "verifying"; patch: CompletionPatch | null; attempted: boolean };

/** Retains the current URL, including OAuth callbacks, while incomplete accounts finish their profile. */
export function ProfileCompletionBoundary({ children }: { children: ReactNode }) {
  const session = useSession();
  const state = useMe();
  if (!session.authenticated) return <>{children}</>;
  return (
    <CompletionSession key={session.privyDid ?? "pending"} did={session.privyDid} state={state}>
      {children}
    </CompletionSession>
  );
}

function CompletionSession({ did, state, children }: { did: string | null; state: MeState; children: ReactNode }) {
  const [flow, setFlow] = useState<Flow | null>(null);
  const current = state.me?.privy_did === did && did && typeof state.me.id === "string" && state.me.id.trim() ? state.me : null;
  let active = flow;
  if (!active && current && !state.loading && !state.error && !isProfileComplete(current)) {
    active = { account: current, phase: "idle", patch: null, attempted: false };
    setFlow(active);
  }
  const confirmed = current && active?.phase === "verifying" && active.patch &&
    confirmsProfileCompletion(current, active.account, active.patch);
  if (!state.loading && !state.error && current && isProfileComplete(current) && (!active || !active.attempted || confirmed)) {
    if (flow) setFlow(null);
    return <>{children}</>;
  }
  if (!active) return <ProfileLoadState state={state} />;
  return (
    <CompletionEditor
      key={active.account.id}
      flow={active}
      state={state}
      onStart={(patch) => setFlow((value) => value && { ...value, phase: "saving", patch, attempted: true })}
      onFailure={() => setFlow((value) => value && { ...value, phase: "idle", patch: null })}
      onVerify={() => {
        setFlow((value) => value && { ...value, phase: "verifying" });
        state.refresh();
      }}
    />
  );
}

function AccountGateFrame({
  children,
  heading,
  busy = false,
  onLogoutBusyChange,
}: {
  children: ReactNode;
  heading?: ReactNode;
  busy?: boolean;
  onLogoutBusyChange?: (busy: boolean) => void;
}) {
  const { locale } = useLocale();
  const copy = getProfileCompletionCopy(locale);
  const { logout } = useSession();
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState(false);
  const logoutPending = useRef(false);
  const alive = useRef(false);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const signOut = async () => {
    if (busy || logoutPending.current) return;
    logoutPending.current = true; setLoggingOut(true); setLogoutError(false);
    onLogoutBusyChange?.(true);
    try { await logout(); } catch { if (alive.current) setLogoutError(true); }
    finally { logoutPending.current = false; if (alive.current) { setLoggingOut(false); onLogoutBusyChange?.(false); } }
  };
  return (
    <div className="flex min-h-dvh flex-1 flex-col bg-bg">
      <div className="mx-auto flex w-full max-w-[832px] flex-col gap-8 px-4 pt-7 pb-12 md:gap-10 md:pt-10">
        <header className="flex items-center justify-between gap-4">
          <span className="inline-flex shrink-0 items-center gap-2">
            <Image src="/dsuc-mark.png" alt="" width={26} height={26} className="size-[26px] object-contain" />
            <span className="font-brand text-[19px] leading-none font-bold tracking-[0.04em] text-fg">DSUC</span>
          </span>
          <Button variant="ghost" size="s" className="min-h-10" disabled={busy || loggingOut} onClick={() => void signOut()}>
            {loggingOut ? copy.loggingOut : copy.logout}
          </Button>
        </header>
        <main className="flex min-w-0 flex-col gap-6 md:gap-8">
          {heading}
          {logoutError && <p role="alert" className="type-body-s text-danger">{copy.logoutError}</p>}
          {children}
        </main>
      </div>
    </div>
  );
}

function ProfileLoadState({ state }: { state: MeState }) {
  const { locale } = useLocale();
  const copy = getProfileCompletionCopy(locale);
  if (state.loading) {
    return (
      <div aria-busy="true" className="flex min-h-dvh flex-1 flex-col items-center justify-center gap-4 bg-bg px-4">
        <span className="inline-flex shrink-0 items-center gap-2 opacity-80">
          <Image src="/dsuc-mark.png" alt="" width={26} height={26} className="size-[26px] object-contain" />
          <span className="font-brand text-[19px] leading-none font-bold tracking-[0.04em] text-fg">DSUC</span>
        </span>
        <div className="h-1 w-24 rounded-full bg-skeleton motion-safe:animate-pulse" />
        <p role="status" className="sr-only">{copy.loading}</p>
      </div>
    );
  }
  const locked = state.error instanceof ApiError && state.error.status === 403;
  return (
    <AccountGateFrame>
      <div role="alert" className="flex flex-col items-start gap-4 rounded-xl border border-line-subtle bg-surface p-5 md:p-7">
        <p className="type-body-s text-soft">{locked ? copy.locked : copy.loadError}</p>
        {!locked && <Button variant="secondary" onClick={state.refresh}>{copy.retry}</Button>}
      </div>
    </AccountGateFrame>
  );
}

function CompletionEditor({ flow, state, onStart, onFailure, onVerify }: {
  flow: Flow;
  state: MeState;
  onStart: (patch: CompletionPatch) => void;
  onFailure: () => void;
  onVerify: () => void;
}) {
  const { locale } = useLocale();
  const copy = getProfileCompletionCopy(locale);
  const [form, setForm] = useState(() => completionForm(flow.account));
  const [touched, setTouched] = useState(false);
  const [visited, setVisited] = useState<Partial<Record<CompletionField, boolean>>>({});
  const [serverField, setServerField] = useState<CompletionField | null>(null);
  const [handleTaken, setHandleTaken] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const inFlight = useRef(false);
  const uploadPending = useRef(false);
  const logoutPending = useRef(false);
  const alive = useRef(false);
  const abort = useRef<AbortController | null>(null);
  const avatarErrorId = useId();
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; abort.current?.abort(); };
  }, []);

  const errors = validateCompletion(form);
  const busy = flow.phase === "saving" || state.loading || uploading || loggingOut;
  const verificationFailed = flow.phase === "verifying" && !state.loading;
  const locked = state.error instanceof ApiError && state.error.status === 403;
  const fieldError = (field: CompletionField) => {
    if (!(touched || visited[field] || serverField === field)) return undefined;
    if (field === "handle" && handleTaken) return copy.errors.handleTaken;
    const issue = errors[field];
    if (field === "display_name") return issue === "required" ? copy.errors.nameRequired : issue === "too_long" ? copy.errors.nameLong : issue || serverField === field ? copy.errors.nameInvalid : undefined;
    if (field === "handle") return issue === "required" ? copy.errors.handleRequired : issue || serverField === field ? copy.errors.handleInvalid : undefined;
    return issue === "required" ? copy.errors.avatarRequired : issue || serverField === field ? copy.errors.avatarInvalid : undefined;
  };
  const change = <K extends keyof CompletionForm>(field: K, value: CompletionForm[K]) => {
    setForm((previous) => ({ ...previous, [field]: value }));
    if (serverField === field) { setServerField(null); setHandleTaken(false); }
    setSaveError(false);
    if (flow.phase === "verifying") onFailure();
  };
  const focusInvalid = () => requestAnimationFrame(() => formRef.current?.querySelector<HTMLElement>("[aria-invalid='true']")?.focus());
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (inFlight.current || uploadPending.current || logoutPending.current || busy || locked) return;
    if (verificationFailed || state.error) { state.refresh(); return; }
    setTouched(true);
    if (Object.keys(errors).length || serverField || uploadError) { focusInvalid(); return; }
    const patch = completionPatch(form);
    inFlight.current = true;
    setSaveError(false);
    onStart(patch);
    const controller = new AbortController(); abort.current = controller;
    try {
      const response = await apiFetch<unknown>("/me", { method: "PATCH", body: JSON.stringify(patch), signal: controller.signal });
      if (!alive.current) return;
      if (!confirmsProfileCompletion(response, flow.account, patch)) throw new Error("Unconfirmed profile response");
      onVerify();
    } catch (error) {
      if (!alive.current) return;
      onFailure();
      const field = error instanceof ApiError && [409, 422].includes(error.status) &&
        (error.field === "display_name" || error.field === "handle" || error.field === "avatar_url") ? error.field :
        error instanceof ApiError && ["handle_taken", "invalid_handle"].includes(error.code) ? "handle" :
        error instanceof ApiError && error.code === "invalid_display_name" ? "display_name" : null;
      if (field) {
        setServerField(field); setHandleTaken(error instanceof ApiError && error.code === "handle_taken"); focusInvalid();
      } else setSaveError(true);
    } finally {
      inFlight.current = false;
      if (abort.current === controller) abort.current = null;
    }
  };

  const alert = locked ? copy.locked : verificationFailed ? copy.verificationError : state.error ? copy.loadError : saveError ? copy.saveError : null;
  const retryRead = verificationFailed || Boolean(state.error);
  const status = uploading ? copy.uploading : flow.phase === "saving" ? copy.saving : state.loading ? copy.verifying : null;
  const avatarError = fieldError("avatar_url");
  return (
    <AccountGateFrame
      busy={busy}
      onLogoutBusyChange={(value) => { logoutPending.current = value; setLoggingOut(value); }}
      heading={(
        <>
          <h1 className="font-display text-[28px] leading-[1.18] font-bold text-fg md:text-[40px]">{copy.title}</h1>
          <p className="type-body-s text-soft">{copy.intro}</p>
        </>
      )}
    >
      <form ref={formRef} noValidate onSubmit={(event) => void submit(event)} className="flex min-w-0 flex-col gap-6 md:gap-8">
        <section aria-label={copy.title} className="flex min-w-0 flex-col gap-6 rounded-xl border border-line-subtle bg-surface p-5 md:p-7">
          <fieldset className="flex min-w-0 flex-col gap-6" tabIndex={-1} aria-invalid={avatarError ? true : undefined} aria-describedby={avatarError ? avatarErrorId : undefined}>
            <legend className="type-label-s mb-6 text-soft">{copy.avatar}</legend>
              <AvatarUpload
                name={form.display_name || form.handle}
                url={form.avatar_url}
                disabled={busy || locked}
                addPhotoLabel={copy.addPhoto}
                uploadErrorMessage={copy.uploadFailed}
                onChange={(url) => { change("avatar_url", url); if (!url) setVisited((value) => ({ ...value, avatar_url: true })); }}
                onBusyChange={(value) => { uploadPending.current = value; setUploading(value); }}
                onErrorChange={(message) => setUploadError(Boolean(message))}
              />
            {avatarError && <p id={avatarErrorId} className="type-body-s text-danger">{avatarError}</p>}
          </fieldset>
          <Field label={copy.name} name="display_name" required autoComplete="name" spellCheck={false} placeholder={copy.namePlaceholder} helper={copy.nameHelper} value={form.display_name} disabled={busy || locked} error={fieldError("display_name")} onChange={(event) => change("display_name", event.target.value)} onBlur={() => setVisited((value) => ({ ...value, display_name: true }))} />
          <Field label={copy.handle} name="handle" required autoComplete="username" autoCapitalize="none" spellCheck={false} placeholder={copy.handlePlaceholder} helper={copy.handleHelper} value={form.handle} disabled={busy || locked} error={fieldError("handle")} onChange={(event) => change("handle", event.target.value.toLowerCase())} onBlur={() => setVisited((value) => ({ ...value, handle: true }))} />
          <p className="type-body-s text-soft">{copy.visibility}</p>
        </section>
        {alert && <p role="alert" className="type-body-s text-danger">{alert}</p>}
        {status && <p role="status" className="type-body-s text-soft">{status}</p>}
        <Button type="submit" variant="primary" className="self-start" disabled={busy || locked || (!retryRead && (Object.keys(errors).length > 0 || Boolean(serverField) || uploadError))} aria-busy={busy || undefined}>
          {flow.phase === "saving" ? copy.saving : state.loading && flow.phase === "verifying" ? copy.verifying : retryRead ? copy.checkAgain : saveError ? copy.retry : copy.save}
        </Button>
      </form>
    </AccountGateFrame>
  );
}
