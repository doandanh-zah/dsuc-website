const RESEND_BATCH_URL = "https://api.resend.com/emails/batch";
const DEFAULT_FROM_EMAIL = "DSUC <noreply@dsuc.website>";
const BATCH_SIZE = 100;
const REQUEST_TIMEOUT_MS = 20_000;

export interface ResendEmailMessage {
  from: string;
  to: string[];
  subject: string;
  html: string;
  text: string;
  reply_to?: string;
}

export interface ResendBatchResult {
  sent: number;
  failed: number;
  error?: string;
}

export type ResendBatchSender = (
  messages: ResendEmailMessage[],
  apiKey: string,
) => Promise<ResendBatchResult>;

export function emailConfig() {
  const apiKey = (process.env.RESEND_API_KEY ?? "").trim();
  const from = (process.env.RESEND_FROM_EMAIL ?? "").trim() || DEFAULT_FROM_EMAIL;
  const replyTo = (process.env.RESEND_REPLY_TO ?? "").trim() || undefined;
  return { configured: Boolean(apiKey), apiKey, from, replyTo };
}

export function escapeHtml(input: string): string {
  return input
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function renderInlineMarkdown(escaped: string): string {
  // Safe [label](https://...) links only
  let out = escaped.replace(
    /\[([^\]]+)\]\((https:\/\/[^\s)]+)\)/g,
    '<a href="$2" style="color:#60a5fa;text-decoration:underline;" target="_blank" rel="noopener noreferrer">$1</a>',
  );
  // Inline code
  out = out.replace(
    /`([^`]+)`/g,
    '<code style="background:#1e293b;color:#e2e8f0;padding:2px 6px;border-radius:4px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:13px;">$1</code>',
  );
  // Bold then italic
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong style="color:#f8fafc;">$1</strong>');
  out = out.replace(/\*([^*]+)\*/g, "<em>$1</em>");
  return out;
}

export function markdownToSafeHtml(markdown: string): string {
  const normalized = markdown.replace(/\r\n/g, "\n").trim();
  if (!normalized) return "";
  const blocks = normalized.split(/\n{2,}/);
  const rendered: string[] = [];

  for (const block of blocks) {
    const lines = block.split("\n").map((l) => l.trimEnd());
    const isList = lines.every((l) => /^[-*]\s+/.test(l.trim()));
    if (isList) {
      const items = lines
        .map((l) => {
          const content = renderInlineMarkdown(escapeHtml(l.trim().replace(/^[-*]\s+/, "")));
          return `<li style="margin:0 0 6px 0;line-height:1.6;">${content}</li>`;
        })
        .join("");
      rendered.push(`<ul style="margin:0 0 16px 0;padding-left:20px;color:#cbd5e1;">${items}</ul>`);
      continue;
    }

    if (lines.length === 1 && /^#{1,3}\s+/.test(lines[0]!.trim())) {
      const heading = renderInlineMarkdown(escapeHtml(lines[0]!.trim().replace(/^#{1,3}\s+/, "")));
      rendered.push(
        `<h2 style="margin:0 0 12px 0;font-size:18px;line-height:1.4;color:#f8fafc;font-weight:600;">${heading}</h2>`,
      );
      continue;
    }

    const htmlLines = lines
      .map((l) => renderInlineMarkdown(escapeHtml(l)))
      .join("<br />");
    rendered.push(`<p style="margin:0 0 14px 0;line-height:1.65;color:#cbd5e1;">${htmlLines}</p>`);
  }

  return rendered.join("\n");
}

export function renderDsucEmail(input: {
  subject: string;
  bodyMarkdown: string;
  ctaLabel?: string | null;
  ctaUrl?: string | null;
}): { html: string; text: string } {
  const safeSubject = escapeHtml(input.subject);
  const bodyHtml = markdownToSafeHtml(input.bodyMarkdown);
  const hasCta = Boolean(input.ctaLabel && input.ctaUrl);
  const ctaBlock = hasCta
    ? `<div style="margin:24px 0 8px 0;">
         <a href="${escapeHtml(input.ctaUrl!)}" target="_blank" rel="noopener noreferrer"
            style="display:inline-block;background:#9945FF;color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;padding:12px 24px;border-radius:8px;">
           ${escapeHtml(input.ctaLabel!)}
         </a>
       </div>`
    : "";

  const html = `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${safeSubject}</title>
</head>
<body style="margin:0;padding:0;background-color:#0b0f19;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#e2e8f0;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#0b0f19;padding:28px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background-color:#111827;border:1px solid #1f2937;border-radius:14px;overflow:hidden;">
          <tr>
            <td style="padding:20px 28px;border-bottom:1px solid #1f2937;background:linear-gradient(90deg,#111827,#171e31);">
              <div style="font-size:13px;letter-spacing:0.08em;text-transform:uppercase;color:#14F195;font-weight:700;">DSUC · DUT Superteam University Club</div>
              <h1 style="margin:8px 0 0 0;font-size:20px;line-height:1.35;color:#f8fafc;font-weight:700;">${safeSubject}</h1>
            </td>
          </tr>
          <tr>
            <td style="padding:24px 28px;font-size:15px;">
              ${bodyHtml}
              ${ctaBlock}
            </td>
          </tr>
          <tr>
            <td style="padding:16px 28px;border-top:1px solid #1f2937;font-size:12px;color:#64748b;line-height:1.5;">
              Email được gửi từ hệ thống <strong>DSUC Website</strong> (<a href="https://dsuc.website" style="color:#94a3b8;text-decoration:underline;">dsuc.website</a>).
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
  textParts.push("", "---", "DSUC · DUT Superteam University Club (https://dsuc.website)");

  return { html, text: textParts.join("\n") };
}

async function defaultSendBatch(
  messages: ResendEmailMessage[],
  apiKey: string,
): Promise<ResendBatchResult> {
  let attempt = 0;
  while (attempt < 2) {
    attempt += 1;
    try {
      const response = await fetch(RESEND_BATCH_URL, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(messages),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      if (response.ok) {
        return { sent: messages.length, failed: 0 };
      }
      const raw = await response.text().catch(() => "");
      if ((response.status === 429 || response.status >= 500) && attempt < 2) {
        await new Promise((r) => setTimeout(r, 500));
        continue;
      }
      return {
        sent: 0,
        failed: messages.length,
        error: `Resend HTTP ${response.status}: ${raw.slice(0, 200)}`,
      };
    } catch (err) {
      if (attempt < 2) {
        await new Promise((r) => setTimeout(r, 500));
        continue;
      }
      const msg = err instanceof Error ? err.message : "Network error";
      return { sent: 0, failed: messages.length, error: msg.slice(0, 200) };
    }
  }
  return { sent: 0, failed: messages.length, error: "Resend batch failed" };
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
}): Promise<{ sentCount: number; failedCount: number; errorSummary: string | null }> {
  const cfg = emailConfig();
  if (!cfg.configured) {
    return {
      sentCount: 0,
      failedCount: input.recipients.length,
      errorSummary: "RESEND_API_KEY chưa được cấu hình trên máy chủ.",
    };
  }
  const { html, text } = renderDsucEmail({
    subject: input.subject,
    bodyMarkdown: input.bodyMarkdown,
    ctaLabel: input.ctaLabel,
    ctaUrl: input.ctaUrl,
  });

  let sentCount = 0;
  let failedCount = 0;
  const errors: string[] = [];

  for (let i = 0; i < input.recipients.length; i += BATCH_SIZE) {
    const chunk = input.recipients.slice(i, i + BATCH_SIZE);
    const messages: ResendEmailMessage[] = chunk.map((email) => ({
      from: cfg.from,
      to: [email],
      subject: input.subject,
      html,
      text,
      ...(cfg.replyTo ? { reply_to: cfg.replyTo } : {}),
    }));
    const res = await activeSender(messages, cfg.apiKey);
    sentCount += res.sent;
    failedCount += res.failed;
    if (res.error) errors.push(res.error);
  }

  return {
    sentCount,
    failedCount,
    errorSummary: errors.length > 0 ? errors.join(" | ").slice(0, 1000) : null,
  };
}
