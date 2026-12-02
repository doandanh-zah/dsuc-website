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

const DSUC_MARK_URL = "https://dsuc.website/dsuc-mark.png";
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
    '<a href="$2" style="color:#8a9bff;text-decoration:underline;text-underline-offset:3px;" target="_blank" rel="noopener noreferrer">$1</a>',
  );
  // Inline code (--code-bg #0a0d12, --yellow #f9fe4d)
  out = out.replace(
    /`([^`]+)`/g,
    `<code style="background-color:#0a0d12;border:1px solid #262b38;color:#f9fe4d;padding:2px 6px;border-radius:4px;font-family:${FONT_MONO};font-size:13px;">$1</code>`,
  );
  // Bold then italic
  out = out.replace(
    /\*\*([^*]+)\*\*/g,
    '<strong style="color:#ffffff;font-weight:600;">$1</strong>',
  );
  out = out.replace(/\*([^*]+)\*/g, '<em style="color:#dce2f8;">$1</em>');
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
        '<hr style="border:none;border-top:1px solid #1e2330;margin:22px 0;" />',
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
          return `<li style="margin:0 0 8px 0;line-height:1.68;color:#c3cae6;">${content}</li>`;
        })
        .join("");
      rendered.push(
        `<ul style="margin:0 0 18px 0;padding-left:20px;color:#c3cae6;">${items}</ul>`,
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
          return `<li style="margin:0 0 8px 0;line-height:1.68;color:#c3cae6;">${content}</li>`;
        })
        .join("");
      rendered.push(
        `<ol style="margin:0 0 18px 0;padding-left:22px;color:#c3cae6;">${items}</ol>`,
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
        `<div style="margin:0 0 18px 0;padding:12px 16px;background-color:#14171d;border-left:3px solid #f9fe4d;border-radius:0 8px 8px 0;color:#c3cae6;line-height:1.65;">${quoteHtml}</div>`,
      );
      continue;
    }

    if (lines.length === 1 && /^#{1,3}\s+/.test(lines[0]!.trim())) {
      const heading = renderInlineMarkdown(
        escapeHtml(lines[0]!.trim().replace(/^#{1,3}\s+/, "")),
      );
      rendered.push(
        `<h2 style="margin:22px 0 10px 0;font-family:${FONT_BRAND};font-size:18px;line-height:1.3;color:#ffffff;font-weight:700;letter-spacing:0.01em;">${heading}</h2>`,
      );
      continue;
    }

    const htmlLines = lines
      .map((l) => renderInlineMarkdown(escapeHtml(l)))
      .join("<br />");
    rendered.push(
      `<p style="margin:0 0 16px 0;line-height:1.7;color:#c3cae6;">${htmlLines}</p>`,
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
           <td align="left" bgcolor="#f9fe4d" style="border-radius:6px;background-color:#f9fe4d;">
             <a href="${escapeHtml(input.ctaUrl!)}" target="_blank" rel="noopener noreferrer"
                style="display:inline-block;padding:13px 26px;font-family:${FONT_MONO};font-size:13px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:#000000;text-decoration:none;border-radius:6px;">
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
  <meta name="color-scheme" content="dark" />
  <meta name="supported-color-schemes" content="dark" />
  <title>${safeSubject}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:wght@400;500;600&family=Chakra+Petch:wght@600;700&family=JetBrains+Mono:wght@400;500;700&family=Unbounded:wght@700&display=swap" />
</head>
<body style="margin:0;padding:0;background-color:#07090c;font-family:${FONT_SANS};color:#c3cae6;-webkit-font-smoothing:antialiased;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;">${safePreheader}</div>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" bgcolor="#07090c" style="background-color:#07090c;padding:32px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" bgcolor="#0e1116" style="max-width:600px;background-color:#0e1116;border:1px solid #262b38;border-radius:12px;overflow:hidden;">
          <!-- Signature DSUC gradient accent stripe (--blue -> --violet -> --yellow) -->
          <tr>
            <td height="3" style="height:3px;line-height:3px;font-size:0;background-color:#f9fe4d;background:linear-gradient(90deg,#011de4 0%,#4b3fd1 52%,#f9fe4d 100%);">&nbsp;</td>
          </tr>
          <!-- Editorial Header -->
          <tr>
            <td style="padding:26px 32px 24px 32px;border-bottom:1px solid #1e2330;background-color:#0e1116;background:linear-gradient(145deg,#101736 0%,#0e1116 58%,#0e1116 100%);">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                <tr>
                  <td align="left" valign="middle">
                    <table role="presentation" cellspacing="0" cellpadding="0">
                      <tr>
                        <td valign="middle" style="padding-right:12px;">
                          <img src="${DSUC_MARK_URL}" width="34" height="34" alt="DSUC" style="display:block;width:34px;height:34px;border-radius:6px;border:1px solid #262b38;" />
                        </td>
                        <td valign="middle">
                          <div style="font-family:${FONT_BRAND};font-size:17px;line-height:1.1;font-weight:700;letter-spacing:0.08em;color:#ffffff;">DSUC</div>
                          <div style="margin-top:3px;font-family:${FONT_MONO};font-size:10px;line-height:1.2;letter-spacing:0.12em;text-transform:uppercase;color:#8790b8;">DUT SUPERTEAM UNIVERSITY CLUB</div>
                        </td>
                      </tr>
                    </table>
                  </td>
                  <td align="right" valign="middle">
                    <span style="display:inline-block;padding:4px 10px;border-radius:999px;border:1px solid rgba(249,254,77,0.45);background-color:rgba(249,254,77,0.08);font-family:${FONT_MONO};font-size:10px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;color:#f9fe4d;white-space:nowrap;">${safeBadge}</span>
                  </td>
                </tr>
              </table>
              <h1 style="margin:22px 0 0 0;font-family:${FONT_DISPLAY};font-size:21px;line-height:1.3;color:#ffffff;font-weight:700;letter-spacing:-0.01em;">${safeSubject}</h1>
            </td>
          </tr>
          <!-- Body -->
          <tr>
            <td style="padding:28px 32px 30px 32px;font-family:${FONT_SANS};font-size:15px;color:#c3cae6;">
              ${bodyHtml}
              ${ctaBlock}
            </td>
          </tr>
          <!-- Footer -->
          <tr>
            <td bgcolor="#0a0d12" style="padding:20px 32px;border-top:1px solid #1e2330;background-color:#0a0d12;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                <tr>
                  <td align="left" style="font-family:${FONT_MONO};font-size:11px;line-height:1.6;letter-spacing:0.04em;color:#8790b8;">
                    <a href="https://dsuc.website" style="color:#ffffff;text-decoration:none;font-weight:700;">DSUC.WEBSITE</a>
                    &nbsp;&middot;&nbsp;
                    <a href="https://dsuc.website/academy" style="color:#8a9bff;text-decoration:none;">Academy</a>
                    &nbsp;&middot;&nbsp;
                    <a href="https://dsuc.website/members" style="color:#8a9bff;text-decoration:none;">Members</a>
                  </td>
                </tr>
                <tr>
                  <td align="left" style="padding-top:8px;font-family:${FONT_SANS};font-size:12px;line-height:1.5;color:#667096;">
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
  badgeLabel?: string | null;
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
    badgeLabel: input.badgeLabel,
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
