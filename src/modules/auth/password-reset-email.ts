import nodemailer, { type Transporter } from "nodemailer";
import { env } from "../../config/env.js";

/** Reset tokens are valid for one hour (matches `resetPasswordTokenExpiresIn`). */
export const PASSWORD_RESET_TTL_MINUTES = 60;

const RESEND_API_URL = "https://api.resend.com/emails";
const RESEND_TIMEOUT_MS = 10_000;
const DEFAULT_RESEND_FROM = "PixelMart <onboarding@resend.dev>";

let smtpTransporter: Transporter | null = null;

const HTML_ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

/** Escape user-controlled values (e.g. the account name) before embedding them in HTML. */
export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => HTML_ESCAPES[char] ?? char);
}

type ResetEmailContent = {
  subject: string;
  html: string;
  text: string;
};

/**
 * Build the branded reset email in both HTML and plain-text form.
 * Pure function so it can be unit tested without Resend credentials.
 */
export function buildPasswordResetEmail({
  name,
  url,
  expiresInMinutes = PASSWORD_RESET_TTL_MINUTES,
}: {
  name?: string | null;
  url: string;
  expiresInMinutes?: number;
}): ResetEmailContent {
  const displayName = name?.trim() || "there";
  const safeName = escapeHtml(displayName);
  const safeUrl = escapeHtml(url);
  const subject = "Reset your PixelMart password";

  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${subject}</title>
  </head>
  <body style="margin:0;padding:0;background-color:#f5efe4;color:#2b2620;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f5efe4;padding:32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background-color:#fffdf8;border:1px solid #e6dccb;border-radius:20px;overflow:hidden;">
            <tr>
              <td style="background-color:#2b2620;padding:22px 32px;">
                <span style="font-size:18px;font-weight:700;letter-spacing:0.02em;color:#fffdf8;">Pixel<span style="color:#f08a5d;">Mart</span></span>
              </td>
            </tr>
            <tr>
              <td style="padding:36px 32px 12px 32px;">
                <p style="margin:0 0 8px 0;font-size:12px;font-weight:600;letter-spacing:0.16em;text-transform:uppercase;color:#b4471d;">Password recovery</p>
                <h1 style="margin:0 0 16px 0;font-size:26px;line-height:1.25;color:#2b2620;">Reset your password</h1>
                <p style="margin:0 0 12px 0;font-size:15px;line-height:1.65;color:#544c42;">Hi ${safeName},</p>
                <p style="margin:0 0 24px 0;font-size:15px;line-height:1.65;color:#544c42;">
                  We received a request to reset the password for your PixelMart account. Click the button below to choose a new one. This link works once and expires in ${expiresInMinutes} minutes.
                </p>
                <table role="presentation" cellspacing="0" cellpadding="0" style="margin:0 0 24px 0;">
                  <tr>
                    <td style="border-radius:12px;background-color:#b4471d;">
                      <a href="${safeUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:13px 26px;font-size:15px;font-weight:600;color:#fffdf8;text-decoration:none;border-radius:12px;">
                        Reset password
                      </a>
                    </td>
                  </tr>
                </table>
                <p style="margin:0 0 8px 0;font-size:13px;line-height:1.65;color:#7a7064;">
                  If the button does not work, copy and paste this link into your browser:
                </p>
                <p style="margin:0 0 24px 0;font-size:13px;line-height:1.6;word-break:break-all;">
                  <a href="${safeUrl}" target="_blank" rel="noopener noreferrer" style="color:#b4471d;">${safeUrl}</a>
                </p>
                <p style="margin:0;padding:16px 0 0 0;border-top:1px solid #e6dccb;font-size:13px;line-height:1.65;color:#7a7064;">
                  If you did not ask to reset your password, you can safely ignore this email. Your current password will stay the same.
                </p>
              </td>
            </tr>
            <tr>
              <td style="padding:20px 32px 28px 32px;font-size:12px;line-height:1.6;color:#8b8175;">
                PixelMart &middot; Digital products from independent creators<br />
                This is an automated message, please do not reply.
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  const text = [
    `Hi ${displayName},`,
    "",
    "We received a request to reset the password for your PixelMart account.",
    `Open this link to choose a new password (valid for ${expiresInMinutes} minutes and usable once):`,
    url,
    "",
    "If you did not ask to reset your password, you can safely ignore this email.",
    "",
    "PixelMart - Digital products from independent creators",
  ].join("\n");

  return { subject, html, text };
}

/** Sender shown in the inbox. Defaults to the SMTP mailbox, then the Resend test sender. */
export function resolveMailFrom(): string {
  if (env.MAIL_FROM) return env.MAIL_FROM;
  if (env.SMTP_USER) return `PixelMart <${env.SMTP_USER}>`;
  return DEFAULT_RESEND_FROM;
}

/** SMTP wins when fully configured; otherwise fall back to Resend if a key is present. */
export function getEmailTransportKind(): "smtp" | "resend" | null {
  if (env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASS) return "smtp";
  if (env.RESEND_API_KEY) return "resend";
  return null;
}

function getSmtpTransporter(): Transporter {
  if (!smtpTransporter) {
    const host = env.SMTP_HOST;
    const user = env.SMTP_USER;
    // Google displays app passwords in groups of four; the spaces are not part of the password.
    const pass = env.SMTP_PASS?.replace(/\s+/g, "");

    smtpTransporter = nodemailer.createTransport({
      host,
      port: env.SMTP_PORT,
      // Nodemailer requires secure: true only for implicit-TLS port 465.
      secure: env.SMTP_PORT === 465,
      auth: { user, pass },
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 20_000,
    });
  }
  return smtpTransporter;
}

/**
 * Send the password reset link.
 * Primary transport: SMTP (e.g. Gmail with an app password) so mail comes from
 * your own mailbox. Fallback: Resend's HTTP API when SMTP is not configured.
 */
export async function sendPasswordResetEmail({
  to,
  name,
  url,
}: {
  to: string;
  name?: string | null;
  url: string;
}): Promise<void> {
  const transport = getEmailTransportKind();
  if (!transport) {
    throw new Error(
      "Email delivery is not configured. Set SMTP_HOST, SMTP_USER and SMTP_PASS (or RESEND_API_KEY) in the server environment to send password reset emails.",
    );
  }

  const { subject, html, text } = buildPasswordResetEmail({ name, url });
  const from = resolveMailFrom();

  if (transport === "smtp") {
    const info = await getSmtpTransporter().sendMail({ from, to, subject, text, html });
    const rejected = Array.isArray(info.rejected) ? info.rejected : [];
    if (rejected.length > 0) {
      throw new Error(
        `SMTP server rejected the password reset email for: ${rejected.join(", ")}`,
      );
    }
    return;
  }

  const response = await fetch(RESEND_API_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to: [to],
      subject,
      html,
      text,
    }),
    signal: AbortSignal.timeout(RESEND_TIMEOUT_MS),
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new Error(
      `Resend rejected the password reset email (HTTP ${response.status}): ${detail.slice(0, 500)}`,
    );
  }
}
