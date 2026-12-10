import { createHmac, timingSafeEqual } from "node:crypto";

const RESEND_BATCH_URL = "https://api.resend.com/emails/batch";
const DEFAULT_FROM_EMAIL = "DUT Superteam University Club <noreply@dsuc.website>";
const BATCH_SIZE = 100;
// Bounded below the 15s API operation deadline so Resend I/O never outlives the HTTP request.
const REQUEST_TIMEOUT_MS = 8_000;
const WEBHOOK_TOLERANCE_SECONDS = 300;

export interface ResendAttachment {
  filename: string;
  content: string;
  content_type?: string;
}

export interface ResendEmailMessage {
  from: string;
  to: string[];
  subject: string;
  html: string;
  text: string;
  reply_to?: string;
  attachments?: ResendAttachment[];
}

export interface ResendBatchResult {
  sent: number;
  failed: number;
  providerMessageIds?: (string | null)[];
  retryable?: boolean;
  retryAfterSeconds?: number;
  error?: string;
}

export type ResendBatchSender = (
  messages: ResendEmailMessage[],
  apiKey: string,
  options?: { idempotencyKey?: string },
) => Promise<ResendBatchResult>;

export function emailConfig() {
  const apiKey = (process.env.RESEND_API_KEY ?? "").trim();
  const from = (process.env.RESEND_FROM_EMAIL ?? "").trim() || DEFAULT_FROM_EMAIL;
  const replyTo = (process.env.RESEND_REPLY_TO ?? "").trim() || undefined;
  const webhookSecret = (process.env.RESEND_WEBHOOK_SECRET ?? "").trim();
  return {
    configured: Boolean(apiKey),
    apiKey,
    from,
    replyTo,
    webhookConfigured: Boolean(webhookSecret),
    webhookSecret,
  };
}

export function sanitizeProviderError(raw: string): string {
  return raw
    .replace(/re_[A-Za-z0-9_]+/g, "[redacted]")
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer [redacted]")
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[email]")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 300);
}

/** Verify Resend (Svix) webhook HMAC-SHA256 signature with 5-minute replay window. */
export function verifyResendWebhookSignature(
  rawBody: string,
  headers: Record<string, string | string[] | undefined>,
  secret: string,
  nowSeconds = Math.floor(Date.now() / 1000),
): boolean {
  const get = (name: string) => {
    const v = headers[name] ?? headers[name.toLowerCase()];
    return Array.isArray(v) ? v[0] : v;
  };
  const svixId = get("svix-id")?.trim();
  const svixTs = get("svix-timestamp")?.trim();
  const svixSig = get("svix-signature")?.trim();
  if (!svixId || !svixTs || !svixSig || !secret) return false;
  if (!/^\d+$/.test(svixTs)) return false;
  const ts = Number(svixTs);
  if (Math.abs(nowSeconds - ts) > WEBHOOK_TOLERANCE_SECONDS) return false;

  const keyRaw = secret.startsWith("whsec_") ? secret.slice(6) : secret;
  const keyBytes = Buffer.from(keyRaw, "base64");
  if (keyBytes.length === 0) return false;
  const signedPayload = `${svixId}.${svixTs}.${rawBody}`;
  const expected = createHmac("sha256", keyBytes).update(signedPayload, "utf8").digest("base64");
  const expectedBuf = Buffer.from(expected, "utf8");

  for (const part of svixSig.split(/\s+/)) {
    const [version, sig] = part.split(",", 2);
    if (version !== "v1" || !sig) continue;
    const sigBuf = Buffer.from(sig, "utf8");
    if (sigBuf.length === expectedBuf.length && timingSafeEqual(sigBuf, expectedBuf)) {
      return true;
    }
  }
  return false;
}

export function escapeHtml(input: string): string {
  return input
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

const DSUC_FAVICON_URL = "https://dsuc.website/icon.png";
const FONT_DISPLAY =
  "'Unbounded','Be Vietnam Pro',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const FONT_BRAND =
  "'Chakra Petch','Be Vietnam Pro',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const FONT_SANS =
  "'Be Vietnam Pro',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const FONT_MONO =
  "'JetBrains Mono',ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace";

function renderInlineMarkdown(escaped: string): string {
  // Safe [label](https://...) links only
  let out = escaped.replace(
    /\[([^\]]+)\]\((https:\/\/[^\s)]+)\)/g,
    '<a class="dsuc-link" href="$2" style="color:#011de4;text-decoration:underline;text-underline-offset:3px;" target="_blank" rel="noopener noreferrer">$1</a>',
  );
  // Inline code
  out = out.replace(
    /`([^`]+)`/g,
    `<code class="dsuc-code" style="background-color:#f1f5f9;border:1px solid #dbe2ee;color:#0f172a;padding:2px 6px;border-radius:4px;font-family:${FONT_MONO};font-size:13px;">$1</code>`,
  );
  // Bold then italic
  out = out.replace(
    /\*\*([^*]+)\*\*/g,
    '<strong class="dsuc-strong" style="color:#0f172a;font-weight:600;">$1</strong>',
  );
  out = out.replace(/\*([^*]+)\*/g, '<em class="dsuc-em" style="color:#334155;">$1</em>');
  return out;
}

function buildPreheader(markdown: string): string {
  const plain = markdown
    .replace(/\r\n/g, " ")
    .replace(/\[([^\]]+)\]\((https:\/\/[^\s)]+)\)/g, "$1")
    .replace(/[#>*_`~-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return plain.length > 140 ? `${plain.slice(0, 137)}...` : plain;
}

export function markdownToSafeHtml(markdown: string): string {
  const normalized = markdown.replace(/\r\n/g, "\n").trim();
  if (!normalized) return "";
  const blocks = normalized.split(/\n{2,}/);
  const rendered: string[] = [];

  for (const block of blocks) {
    const lines = block.split("\n").map((l) => l.trimEnd());

    if (lines.length === 1 && /^-{3,}$/.test(lines[0]!.trim())) {
      rendered.push(
        '<hr class="dsuc-hr" style="border:none;border-top:1px solid #e2e8f0;margin:22px 0;" />',
      );
      continue;
    }

    const isUnorderedList = lines.every((l) => /^[-*]\s+/.test(l.trim()));
    if (isUnorderedList) {
      const items = lines
        .map((l) => {
          const content = renderInlineMarkdown(
            escapeHtml(l.trim().replace(/^[-*]\s+/, "")),
          );
          return `<li class="dsuc-text" style="margin:0 0 8px 0;line-height:1.68;color:#334155;">${content}</li>`;
        })
        .join("");
      rendered.push(
        `<ul class="dsuc-text" style="margin:0 0 18px 0;padding-left:20px;color:#334155;">${items}</ul>`,
      );
      continue;
    }

    const isOrderedList = lines.every((l) => /^\d+\.\s+/.test(l.trim()));
    if (isOrderedList) {
      const items = lines
        .map((l) => {
          const content = renderInlineMarkdown(
            escapeHtml(l.trim().replace(/^\d+\.\s+/, "")),
          );
          return `<li class="dsuc-text" style="margin:0 0 8px 0;line-height:1.68;color:#334155;">${content}</li>`;
        })
        .join("");
      rendered.push(
        `<ol class="dsuc-text" style="margin:0 0 18px 0;padding-left:22px;color:#334155;">${items}</ol>`,
      );
      continue;
    }

    const isQuote = lines.every((l) => /^>\s?/.test(l.trim()));
    if (isQuote) {
      const quoteHtml = lines
        .map((l) =>
          renderInlineMarkdown(escapeHtml(l.trim().replace(/^>\s?/, ""))),
        )
        .join("<br />");
      rendered.push(
        `<div class="dsuc-quote" style="margin:0 0 18px 0;padding:12px 16px;background-color:#f8fafc;border-left:3px solid #011de4;border-radius:0 8px 8px 0;color:#334155;line-height:1.65;">${quoteHtml}</div>`,
      );
      continue;
    }

    if (lines.length === 1 && /^#{1,3}\s+/.test(lines[0]!.trim())) {
      const heading = renderInlineMarkdown(
        escapeHtml(lines[0]!.trim().replace(/^#{1,3}\s+/, "")),
      );
      rendered.push(
        `<h2 class="dsuc-h2" style="margin:22px 0 10px 0;font-family:${FONT_BRAND};font-size:18px;line-height:1.3;color:#0f172a;font-weight:700;letter-spacing:0.01em;">${heading}</h2>`,
      );
      continue;
    }

    const htmlLines = lines
      .map((l) => renderInlineMarkdown(escapeHtml(l)))
      .join("<br />");
    rendered.push(
      `<p class="dsuc-text" style="margin:0 0 16px 0;line-height:1.7;color:#334155;">${htmlLines}</p>`,
    );
  }

  return rendered.join("\n");
}

export function renderDsucEmail(input: {
  subject: string;
  bodyMarkdown: string;
  ctaLabel?: string | null;
  ctaUrl?: string | null;
  badgeLabel?: string | null;
}): { html: string; text: string } {
  const safeSubject = escapeHtml(input.subject);
  const safeBadge = escapeHtml((input.badgeLabel ?? "DISPATCH").trim() || "DISPATCH");
  const safePreheader = escapeHtml(buildPreheader(input.bodyMarkdown));
  const bodyHtml = markdownToSafeHtml(input.bodyMarkdown);
  const hasCta = Boolean(input.ctaLabel && input.ctaUrl);
  const ctaBlock = hasCta
    ? `<table role="presentation" cellspacing="0" cellpadding="0" style="margin:26px 0 6px 0;">
         <tr>
           <td class="dsuc-cta-td" align="left" bgcolor="#07090c" style="border-radius:6px;background-color:#07090c;">
             <a class="dsuc-cta-a" href="${escapeHtml(input.ctaUrl!)}" target="_blank" rel="noopener noreferrer"
                style="display:inline-block;padding:13px 26px;font-family:${FONT_MONO};font-size:13px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:#f9fe4d;text-decoration:none;border-radius:6px;">
               ${escapeHtml(input.ctaLabel!)} &rarr;
             </a>
           </td>
         </tr>
       </table>`
    : "";

  const html = `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <meta name="color-scheme" content="light dark" />
  <meta name="supported-color-schemes" content="light dark" />
  <title>${safeSubject}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:wght@400;500;600&family=Chakra+Petch:wght@600;700&family=JetBrains+Mono:wght@400;500;700&family=Unbounded:wght@700&display=swap" />
  <style>
    :root { color-scheme: light dark; supported-color-schemes: light dark; }
    @media (prefers-color-scheme: dark) {
      .dsuc-bg { background-color: #07090c !important; }
      .dsuc-card { background-color: #0e1116 !important; border-color: #262b38 !important; }
      .dsuc-body { background-color: #0e1116 !important; color: #c3cae6 !important; }
      .dsuc-text { color: #c3cae6 !important; }
      .dsuc-strong, .dsuc-h2 { color: #ffffff !important; }
      .dsuc-em { color: #dce2f8 !important; }
      .dsuc-link { color: #8a9bff !important; }
      .dsuc-code { background-color: #0a0d12 !important; border-color: #262b38 !important; color: #f9fe4d !important; }
      .dsuc-quote { background-color: #14171d !important; border-left-color: #f9fe4d !important; color: #c3cae6 !important; }
      .dsuc-hr { border-top-color: #1e2330 !important; }
      .dsuc-cta-td { background-color: #f9fe4d !important; }
      .dsuc-cta-a { color: #000000 !important; }
      .dsuc-footer { background-color: #0a0d12 !important; border-top-color: #1e2330 !important; }
      .dsuc-footer-brand { color: #ffffff !important; }
      .dsuc-footer-link { color: #8a9bff !important; }
      .dsuc-footer-note { color: #8790b8 !important; }
    }
    [data-ogsc] .dsuc-bg { background-color: #07090c !important; }
    [data-ogsc] .dsuc-card { background-color: #0e1116 !important; border-color: #262b38 !important; }
    [data-ogsc] .dsuc-body, [data-ogsc] .dsuc-text { color: #c3cae6 !important; }
    [data-ogsc] .dsuc-strong, [data-ogsc] .dsuc-h2 { color: #ffffff !important; }
    [data-ogsc] .dsuc-link { color: #8a9bff !important; }
    [data-ogsc] .dsuc-quote { background-color: #14171d !important; border-left-color: #f9fe4d !important; color: #c3cae6 !important; }
    [data-ogsc] .dsuc-cta-td { background-color: #f9fe4d !important; }
    [data-ogsc] .dsuc-cta-a { color: #000000 !important; }
    [data-ogsc] .dsuc-footer { background-color: #0a0d12 !important; border-top-color: #1e2330 !important; }
    [data-ogsc] .dsuc-footer-brand { color: #ffffff !important; }
    [data-ogsc] .dsuc-footer-link { color: #8a9bff !important; }
    [data-ogsc] .dsuc-footer-note { color: #8790b8 !important; }
  </style>
</head>
<body class="dsuc-bg" style="margin:0;padding:0;background-color:#f4f6fb;font-family:${FONT_SANS};color:#334155;-webkit-font-smoothing:antialiased;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;">${safePreheader}</div>
  <table class="dsuc-bg" role="presentation" width="100%" cellspacing="0" cellpadding="0" bgcolor="#f4f6fb" style="background-color:#f4f6fb;padding:32px 12px;">
    <tr>
      <td align="center">
        <table class="dsuc-card" role="presentation" width="100%" cellspacing="0" cellpadding="0" bgcolor="#ffffff" style="max-width:600px;background-color:#ffffff;border:1px solid #e2e6f0;border-radius:12px;overflow:hidden;">
          <!-- Signature DSUC gradient accent stripe (--blue -> --violet -> --yellow) -->
          <tr>
            <td height="3" style="height:3px;line-height:3px;font-size:0;background-color:#011de4;background:linear-gradient(90deg,#011de4 0%,#4b3fd1 55%,#f9fe4d 100%);">&nbsp;</td>
          </tr>
          <!-- DSUC Editorial Header -->
          <tr>
            <td bgcolor="#0b0e14" style="padding:26px 32px 24px 32px;background-color:#0b0e14;background-image:linear-gradient(145deg,#101736 0%,#0b0e14 60%,#0b0e14 100%);">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                <tr>
                  <td align="left" valign="middle">
                    <table role="presentation" cellspacing="0" cellpadding="0">
                      <tr>
                        <td valign="middle" style="padding-right:12px;">
                          <img src="${DSUC_FAVICON_URL}" width="36" height="36" alt="DUT Superteam University Club" style="display:block;width:36px;height:36px;border-radius:8px;border:1px solid #262b38;" />
                        </td>
                        <td valign="middle">
                          <div style="font-family:${FONT_BRAND};font-size:15px;line-height:1.2;font-weight:700;letter-spacing:0.02em;color:#ffffff;">DUT Superteam University Club</div>
                          <div style="margin-top:3px;font-family:${FONT_MONO};font-size:10px;line-height:1.2;letter-spacing:0.1em;text-transform:uppercase;color:#9aa3c7;">dsuc.website</div>
                        </td>
                      </tr>
                    </table>
                  </td>
                  <td align="right" valign="middle">
                    <span style="display:inline-block;padding:4px 10px;border-radius:999px;border:1px solid rgba(249,254,77,0.5);background-color:rgba(249,254,77,0.1);font-family:${FONT_MONO};font-size:10px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;color:#f9fe4d;white-space:nowrap;">${safeBadge}</span>
                  </td>
                </tr>
              </table>
              <h1 style="margin:22px 0 0 0;font-family:${FONT_DISPLAY};font-size:21px;line-height:1.3;color:#ffffff;font-weight:700;letter-spacing:-0.01em;">${safeSubject}</h1>
            </td>
          </tr>
          <!-- Body -->
          <tr>
            <td class="dsuc-body" bgcolor="#ffffff" style="padding:28px 32px 30px 32px;background-color:#ffffff;font-family:${FONT_SANS};font-size:15px;color:#334155;">
              ${bodyHtml}
              ${ctaBlock}
            </td>
          </tr>
          <!-- Footer -->
          <tr>
            <td class="dsuc-footer" bgcolor="#f8fafc" style="padding:20px 32px;border-top:1px solid #e2e6f0;background-color:#f8fafc;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                <tr>
                  <td align="left" style="font-family:${FONT_MONO};font-size:11px;line-height:1.6;letter-spacing:0.04em;color:#64748b;">
                    <a class="dsuc-footer-brand" href="https://dsuc.website" style="color:#0f172a;text-decoration:none;font-weight:700;">DSUC.WEBSITE</a>
                    &nbsp;&middot;&nbsp;
                    <a class="dsuc-footer-link" href="https://dsuc.website/academy" style="color:#011de4;text-decoration:none;">Academy</a>
                    &nbsp;&middot;&nbsp;
                    <a class="dsuc-footer-link" href="https://dsuc.website/members" style="color:#011de4;text-decoration:none;">Members</a>
                  </td>
                </tr>
                <tr>
                  <td class="dsuc-footer-note" align="left" style="padding-top:8px;font-family:${FONT_SANS};font-size:12px;line-height:1.5;color:#64748b;">
                    DUT Superteam University Club &middot; Trường ĐH Bách Khoa – ĐH Đà Nẵng.
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const textParts = [input.subject, "", input.bodyMarkdown.trim()];
  if (hasCta) {
    textParts.push("", `${input.ctaLabel}: ${input.ctaUrl}`);
  }
  textParts.push("", "---", "DUT Superteam University Club (https://dsuc.website)");

  return { html, text: textParts.join("\n") };
}

function parseRetryAfter(header: string | null): number | undefined {
  if (!header) return undefined;
  const secs = Number(header.trim());
  if (Number.isFinite(secs) && secs >= 0) return Math.min(Math.ceil(secs), 3600);
  const dateMs = Date.parse(header);
  if (Number.isFinite(dateMs)) {
    return Math.min(Math.max(1, Math.ceil((dateMs - Date.now()) / 1000)), 3600);
  }
  return undefined;
}

async function defaultSendBatch(
  messages: ResendEmailMessage[],
  apiKey: string,
  options?: { idempotencyKey?: string },
): Promise<ResendBatchResult> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${apiKey}`,
    "Content-Type": "application/json",
  };
  if (options?.idempotencyKey) {
    headers["Idempotency-Key"] = options.idempotencyKey;
  }
  try {
    const response = await fetch(RESEND_BATCH_URL, {
      method: "POST",
      headers,
      body: JSON.stringify(messages),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (response.ok) {
      let providerMessageIds: (string | null)[] = messages.map(() => null);
      try {
        const parsed = (await response.json()) as { data?: Array<{ id?: unknown }> };
        if (Array.isArray(parsed?.data)) {
          providerMessageIds = messages.map((_, idx) => {
            const id = parsed.data?.[idx]?.id;
            return typeof id === "string" && id.trim() ? id.trim() : null;
          });
        }
      } catch {
        // Provider accepted batch; preserve null IDs if JSON body was empty
      }
      return { sent: messages.length, failed: 0, providerMessageIds };
    }
    const raw = await response.text().catch(() => "");
    const retryable = response.status === 429 || response.status >= 500;
    const retryAfterSeconds = parseRetryAfter(response.headers.get("retry-after"));
    return {
      sent: 0,
      failed: messages.length,
      retryable,
      retryAfterSeconds,
      error: `Resend HTTP ${response.status}: ${sanitizeProviderError(raw)}`,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Network error";
    return {
      sent: 0,
      failed: messages.length,
      retryable: true,
      error: sanitizeProviderError(msg),
    };
  }
}

let activeSender: ResendBatchSender = defaultSendBatch;

export function setResendSender(fn: ResendBatchSender | null) {
  activeSender = fn ?? defaultSendBatch;
}

export async function sendViaResendBatches(input: {
  recipients: string[];
  subject: string;
  bodyMarkdown: string;
  ctaLabel?: string | null;
  ctaUrl?: string | null;
  badgeLabel?: string | null;
  attachments?: ResendAttachment[];
  idempotencyPrefix?: string;
}): Promise<{
  sentCount: number;
  failedCount: number;
  providerMessageIds: (string | null)[];
  retryable: boolean;
  retryAfterSeconds?: number;
  errorSummary: string | null;
}> {
  const cfg = emailConfig();
  if (!cfg.configured) {
    return {
      sentCount: 0,
      failedCount: input.recipients.length,
      providerMessageIds: input.recipients.map(() => null),
      retryable: false,
      errorSummary: "RESEND_API_KEY chưa được cấu hình trên máy chủ.",
    };
  }
  const { html, text } = renderDsucEmail({
    subject: input.subject,
    bodyMarkdown: input.bodyMarkdown,
    ctaLabel: input.ctaLabel,
    ctaUrl: input.ctaUrl,
    badgeLabel: input.badgeLabel,
  });

  let sentCount = 0;
  let failedCount = 0;
  let retryable = false;
  let retryAfterSeconds: number | undefined;
  const providerMessageIds: (string | null)[] = [];
  const errors: string[] = [];

  for (let i = 0; i < input.recipients.length; i += BATCH_SIZE) {
    const batchIdx = Math.floor(i / BATCH_SIZE);
    const chunk = input.recipients.slice(i, i + BATCH_SIZE);
    const messages: ResendEmailMessage[] = chunk.map((email) => ({
      from: cfg.from,
      to: [email],
      subject: input.subject,
      html,
      text,
      ...(cfg.replyTo ? { reply_to: cfg.replyTo } : {}),
      ...(input.attachments?.length ? { attachments: input.attachments } : {}),
    }));
    const idempotencyKey = input.idempotencyPrefix
      ? `${input.idempotencyPrefix}-b${batchIdx}`.slice(0, 256)
      : undefined;
    const res = await activeSender(messages, cfg.apiKey, { idempotencyKey });
    sentCount += res.sent;
    failedCount += res.failed;
    if (res.retryable) retryable = true;
    if (res.retryAfterSeconds !== undefined) {
      retryAfterSeconds = Math.max(retryAfterSeconds ?? 0, res.retryAfterSeconds);
    }
    const chunkIds = res.providerMessageIds ?? chunk.map(() => null);
    for (let j = 0; j < chunk.length; j++) {
      providerMessageIds.push(chunkIds[j] ?? null);
    }
    if (res.error) errors.push(sanitizeProviderError(res.error));
  }

  return {
    sentCount,
    failedCount,
    providerMessageIds,
    retryable,
    retryAfterSeconds,
    errorSummary: errors.length > 0 ? errors.join(" | ").slice(0, 500) : null,
  };
}
