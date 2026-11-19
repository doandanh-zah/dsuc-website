"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Button, buttonClass } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import {
  AwardIcon,
  CheckCircleIcon,
  CloseIcon,
  CopyIcon,
  ExternalLinkIcon,
  InfoIcon,
  RefreshIcon,
  SearchIcon,
} from "@/components/ui/icons";
import { Toast } from "@/components/ui/toast";
import {
  certificatePath,
  formatCertificateDate,
  isCertificateCode,
  normalizeCertificateCode,
  parseCertificate,
  verifyHref,
  type Certificate,
} from "@/lib/academy/certificate";
import { ApiError, apiFetch } from "@/lib/api/client";

type State =
  | { kind: "loading" }
  | { kind: "valid"; cert: Certificate }
  | { kind: "revoked"; cert: Certificate }
  | { kind: "not_found" }
  | { kind: "error" };

/** "/verify/<code>" → raw code from the address bar, or "" (the page passes its param; this is a fallback). */
function decodeCode(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

/**
 * Public certificate check, Figma "Verify" (valid 95:124 / 95:864, not valid 95:1100 / 95:1828).
 * The code is normalized and its format checked before anything is sent to the API.
 */
export function VerifyView({ rawCode }: { rawCode: string }) {
  const typed = decodeCode(rawCode);
  const code = normalizeCertificateCode(typed);
  const wellFormed = isCertificateCode(code);
  const [state, setState] = useState<State>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);

  // Lower case or spaces in the link: show the canonical address.
  useEffect(() => {
    if (wellFormed && typed !== code) window.location.replace(verifyHref(code));
  }, [wellFormed, typed, code]);

  useEffect(() => {
    if (!wellFormed) return;
    let cancelled = false;
    apiFetch<unknown>(certificatePath(code)).then(
      (raw) => {
        if (cancelled) return;
        const cert = parseCertificate(raw);
        if (!cert) setState({ kind: "not_found" });
        else setState({ kind: cert.status === "valid" ? "valid" : "revoked", cert });
      },
      (e: unknown) => {
        if (cancelled) return;
        setState(e instanceof ApiError && e.status === 404 ? { kind: "not_found" } : { kind: "error" });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [code, wellFormed, attempt]);

  const retry = useCallback(() => {
    setState({ kind: "loading" });
    setAttempt((n) => n + 1);
  }, []);

  if (!wellFormed) return <NotValid code={typed.trim()} reason="format" />;
  switch (state.kind) {
    case "loading":
      return <Loading />;
    case "valid":
      return <Valid cert={state.cert} />;
    case "revoked":
      return <NotValid code={code} reason="revoked" revokedAt={state.cert.revoked_at} />;
    case "not_found":
      return <NotValid code={code} reason="not_found" />;
    case "error":
      return <LoadError onRetry={retry} />;
  }
}

function Halo({ soft = false }: { soft?: boolean }) {
  return (
    <div
      aria-hidden="true"
      className={`halo ${soft ? "halo-soft" : ""} top-[-150px] left-1/2 -z-10 h-[420px] w-[600px] -translate-x-1/2 md:top-[-260px] md:h-[600px] md:w-[1000px]`}
    />
  );
}

function Eyebrow() {
  return <p className="type-micro text-[var(--accent-text)]">Xác minh chứng chỉ</p>;
}

function StatusPill({ tone, icon, children }: { tone: "success" | "danger"; icon: ReactNode; children: ReactNode }) {
  const color =
    tone === "success"
      ? "border-[var(--success-text)] bg-[var(--success-bg)] text-[var(--success-text)]"
      : "border-danger bg-[var(--danger-bg)] text-danger";
  return (
    <p className={`flex items-center gap-2 rounded-full border px-[14px] py-2 text-[15px] leading-[1.3] font-medium ${color}`}>
      {icon}
      {children}
    </p>
  );
}

function Valid({ cert }: { cert: Certificate }) {
  const [toast, setToast] = useState<string | null>(null);
  const clearToast = useCallback(() => setToast(null), []);

  async function copyLink() {
    const url = `${window.location.origin}${verifyHref(cert.code)}`;
    try {
      await navigator.clipboard.writeText(url);
      setToast("Đã sao chép liên kết");
    } catch {
      setToast("Không sao chép được. Hãy sao chép địa chỉ trên thanh trình duyệt.");
    }
  }

  return (
    <>
      <Halo />
      <Eyebrow />
      <StatusPill tone="success" icon={<CheckCircleIcon size={16} />}>
        Chứng chỉ hợp lệ
      </StatusPill>
      <article
        aria-labelledby="cert-holder"
        className="flex w-full flex-col gap-4 rounded-xl border border-accent bg-surface p-5 shadow-glow-yellow md:gap-6 md:p-10"
      >
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-2">
            <Image src="/dsuc-mark.png" alt="" width={26} height={26} className="size-6 object-contain md:size-[26px]" />
            <span className="font-brand text-[17.5px] leading-none font-bold tracking-[0.04em] text-fg md:text-[19px]">DSUC</span>
          </span>
          <AwardIcon className="size-6 text-accent md:size-8" />
        </div>
        <p className="type-micro text-dim">Chứng nhận hoàn thành</p>
        <h1 id="cert-holder" className="font-display text-[28px] leading-[1.16] font-bold break-words text-fg uppercase md:text-[40px]">
          {cert.holder_name}
        </h1>
        <p className="type-body-s text-soft md:text-[16px] md:leading-[1.55]">đã hoàn thành khoá học</p>
        <p className="type-h4 break-words text-[var(--accent-text)] md:font-display md:text-[32px] md:leading-[1.18] md:font-bold md:uppercase">
          {cert.course.title}
        </p>
        <dl className="flex flex-col gap-[10px] border-t border-line-subtle pt-4 md:flex-row md:gap-4">
          <Meta label="Ngày cấp">{formatCertificateDate(cert.issued_at)}</Meta>
          <Meta label="Mã chứng chỉ" mono>
            {cert.code}
          </Meta>
          <Meta label="Cấp bởi">{cert.issuer}</Meta>
        </dl>
      </article>
      <div className="flex w-full flex-col gap-3 md:w-auto md:flex-row md:justify-center">
        <Button variant="secondary" className="w-full justify-start md:w-auto md:justify-center" icon={<CopyIcon />} onClick={copyLink}>
          Sao chép liên kết
        </Button>
        <Link
          href={`/academy/${encodeURIComponent(cert.course.slug)}`}
          className={buttonClass("ghost", "m", "w-full justify-start md:w-auto md:justify-center")}
        >
          Xem khoá học
          <ExternalLinkIcon />
        </Link>
      </div>
      <p className="type-micro text-center text-dim">
        Trang này công khai. Ai có liên kết đều xem được tên, khoá học, ngày cấp và mã.
      </p>
      <Toast message={toast} onDone={clearToast} />
    </>
  );
}

function Meta({ label, mono = false, children }: { label: string; mono?: boolean; children: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-1 md:flex-1 md:flex-col md:justify-start">
      <dt className="type-micro text-dim">{label}</dt>
      <dd className={mono ? "type-code text-right text-fg md:text-left" : "type-body-s text-right text-fg md:text-left"}>{children}</dd>
    </div>
  );
}

function NotValid({ code, reason, revokedAt = null }: { code: string; reason: "format" | "not_found" | "revoked"; revokedAt?: string | null }) {
  const shown = code.length > 40 ? `${code.slice(0, 40)}…` : code;
  const title =
    reason === "revoked"
      ? `Chứng chỉ ${shown} đã bị thu hồi`
      : reason === "format"
        ? shown
          ? `“${shown}” không phải mã chứng chỉ`
          : "Chưa có mã chứng chỉ"
        : `Mã ${shown} không khớp chứng chỉ nào`;
  const text =
    reason === "revoked"
      ? `${revokedAt ? `Chứng chỉ này bị thu hồi ngày ${formatCertificateDate(revokedAt)} và không còn hiệu lực.` : "Chứng chỉ này không còn hiệu lực."} Kiểm tra lại mã, hoặc nhập mã khác bên dưới.`
      : reason === "format"
        ? "Mã chứng chỉ có dạng DSUC-XX-XXXXXX. Kiểm tra lại mã trên chứng chỉ, hoặc nhập lại bên dưới."
        : "Mã có thể bị gõ sai, hoặc chứng chỉ đã bị thu hồi. Kiểm tra lại mã trên chứng chỉ, hoặc nhập lại bên dưới.";

  return (
    <>
      <Halo soft />
      <Eyebrow />
      <StatusPill tone="danger" icon={<CloseIcon size={16} />}>
        {reason === "revoked" ? "Chứng chỉ đã bị thu hồi" : "Không tìm thấy chứng chỉ"}
      </StatusPill>
      <section
        aria-labelledby="verify-title"
        className="flex w-full flex-col items-center gap-4 rounded-xl border border-line bg-surface p-5 md:p-10"
      >
        <span aria-hidden="true" className="flex size-16 items-center justify-center rounded-full bg-[var(--danger-bg)] text-danger">
          <InfoIcon size={28} />
        </span>
        <h1 id="verify-title" className="type-h4 text-center break-words text-fg md:type-h3">
          {title}
        </h1>
        <p className="type-body-s text-center text-soft">{text}</p>
        <CodeForm initial={reason === "format" ? "" : code} />
      </section>
      <p className="type-body-s flex w-full items-center gap-[10px] rounded-lg border border-[var(--warning)] bg-[var(--warning-bg)] p-[14px] text-fg">
        <InfoIcon size={16} className="shrink-0 text-[var(--warning)]" />
        Chứng chỉ bị thu hồi cũng hiện là không hợp lệ. Cần hỏi thêm, liên hệ ban chủ nhiệm DSUC.
      </p>
    </>
  );
}

/** Code input: normalized (trim + upper case) and format-checked here; only a well-formed code is looked up. */
function CodeForm({ initial }: { initial: string }) {
  const [value, setValue] = useState(initial);
  const [error, setError] = useState<string | undefined>();

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const code = normalizeCertificateCode(value);
    if (!isCertificateCode(code)) {
      setError("Mã chưa đúng dạng DSUC-XX-XXXXXX (chữ và số).");
      return;
    }
    setError(undefined);
    // A public lookup needs a fresh document and matching share metadata. Avoid a
    // streamed route transition competing with deferred login-provider updates.
    window.location.assign(verifyHref(code));
  }

  return (
    <form onSubmit={submit} noValidate className="flex w-full flex-col gap-4">
      <Field
        label="Mã chứng chỉ"
        name="code"
        value={value}
        onChange={(e) => {
          setValue(e.target.value);
          if (error) setError(undefined);
        }}
        placeholder="DSUC-RA-"
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
        maxLength={32}
        helper="Dạng DSUC-XX-XXXXXX, không phân biệt hoa thường."
        error={error}
        className="[&_input]:uppercase"
      />
      <Button type="submit" className="w-full justify-start" icon={<SearchIcon />}>
        Kiểm tra
      </Button>
    </form>
  );
}

function Loading() {
  return (
    <>
      <Halo />
      <Eyebrow />
      <div aria-busy="true" aria-label="Đang kiểm tra chứng chỉ" className="flex w-full flex-col items-center gap-4 md:gap-5">
        <div className="h-[38px] w-[190px] animate-pulse rounded-full bg-skeleton" />
        <div className="h-[420px] w-full animate-pulse rounded-xl bg-skeleton md:h-[300px]" />
      </div>
    </>
  );
}

function LoadError({ onRetry }: { onRetry: () => void }) {
  return (
    <>
      <Halo soft />
      <Eyebrow />
      <section className="flex w-full flex-col items-center gap-4 rounded-xl border border-line bg-surface p-5 text-center md:p-10">
        <h1 className="type-h4 text-fg md:type-h3">Chưa kiểm tra được chứng chỉ</h1>
        <p className="type-body-s text-soft">Máy chủ chưa phản hồi. Kiểm tra kết nối mạng rồi thử lại.</p>
        <Button variant="secondary" icon={<RefreshIcon />} onClick={onRetry}>
          Thử lại
        </Button>
      </section>
    </>
  );
}
