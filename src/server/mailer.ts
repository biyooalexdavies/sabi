import nodemailer from "nodemailer";
import { z } from "zod";
import { formatMinorIso } from "@/server/currency";

export interface MailerConfig {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  from: string;
  appUrl: string;
}

export interface MailPayload {
  from: string;
  to: string;
  subject: string;
  text: string;
  html: string;
}

const mailerEnvSchema = z.object({
  SMTP_HOST: z.string().trim().optional(),
  SMTP_PORT: z.string().trim().optional(),
  SMTP_SECURE: z.string().trim().optional(),
  SMTP_USER: z.string().trim().optional(),
  SMTP_PASS: z.string().trim().optional(),
  SMTP_FROM: z.string().trim().optional(),
  APP_URL: z.string().trim().optional(),
});

export function getMailerConfig(
  rawEnv: Record<string, string | undefined> = process.env,
): MailerConfig {
  const parsed = mailerEnvSchema.parse(rawEnv);
  const parsedPort = Number.parseInt(parsed.SMTP_PORT ?? "587", 10);
  const port = Number.isNaN(parsedPort) ? 587 : parsedPort;
  const secure = parsed.SMTP_SECURE === "true" || port === 465;
  const appUrl = (parsed.APP_URL || "http://localhost:3000").replace(/\/+$/, "");

  return {
    host: parsed.SMTP_HOST || "smtp.gmail.com",
    port,
    secure,
    user: parsed.SMTP_USER || "",
    pass: (parsed.SMTP_PASS || "").replace(/\s+/g, ""),
    from: parsed.SMTP_FROM || "Sabi <no-reply@sabi.edu.ng>",
    appUrl,
  };
}

export function buildPasswordResetUrl(appUrl: string, resetToken: string): string {
  const cleanBase = appUrl.replace(/\/+$/, "");
  return `${cleanBase}/auth?view=reset-password&token=${encodeURIComponent(resetToken)}`;
}

export function createNodemailerTransport(config: MailerConfig) {
  return nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.secure,
    auth: config.user ? { user: config.user, pass: config.pass } : undefined,
  });
}

function renderSabiBrandHtml(params: {
  heading: string;
  bodyPrimary: string;
  bodySecondary: string;
  ctaLabel: string;
  ctaUrl: string;
  securityNote: string;
}): string {
  return [
    `<div style="background-color:#ffffff;color:#000000;font-family:'Google Sans',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;letter-spacing:-0.4px;padding:32px 16px;">`,
    `<div style="max-width:480px;margin:0 auto;border:1px solid #000000;padding:32px 24px;">`,
    `<div style="margin-bottom:24px;padding-bottom:16px;border-bottom:1px solid #000000;">`,
    `<span style="display:inline-block;width:12px;height:12px;background-color:#000000;margin-right:8px;vertical-align:middle;"></span>`,
    `<span style="font-size:20px;font-weight:700;letter-spacing:-0.6px;vertical-align:middle;">Sabi</span>`,
    `<span style="display:inline-block;width:4px;height:4px;background-color:#000000;margin-left:2px;vertical-align:baseline;"></span>`,
    `</div>`,
    `<h1 style="font-size:20px;font-weight:700;margin:0 0 16px 0;line-height:1.2;">${params.heading}</h1>`,
    `<p style="font-size:15px;line-height:1.5;margin:0 0 12px 0;">${params.bodyPrimary}</p>`,
    `<p style="font-size:15px;line-height:1.5;margin:0 0 24px 0;">${params.bodySecondary}</p>`,
    `<p style="margin:0 0 24px 0;"><a href="${params.ctaUrl}" style="display:inline-block;background-color:#000000;color:#ffffff;border:1px solid #000000;padding:12px 20px;font-size:15px;font-weight:600;text-decoration:none;">${params.ctaLabel}</a></p>`,
    `<p style="font-size:13px;line-height:1.5;margin:0;padding-top:16px;border-top:1px solid #000000;">${params.securityNote}</p>`,
    `</div>`,
    `</div>`,
  ].join("");
}

export function buildAuthSuccessEmail(
  mode: "signup" | "login",
  toEmail: string,
  config: MailerConfig,
): MailPayload {
  const dashboardUrl = `${config.appUrl}/dashboard`;
  const authUrl = `${config.appUrl}/auth`;
  const isSignup = mode === "signup";
  const subject = isSignup
    ? "Welcome to Sabi — Your account is ready"
    : "New sign-in to your Sabi account";
  const heading = isSignup ? "Welcome to Sabi." : "You signed in to Sabi.";
  const bodyPrimary = isSignup
    ? "Your Sabi account has been created with this email address."
    : "Your Sabi account was just accessed with this email address.";
  const bodySecondary = isSignup
    ? "You can now ask course questions and run guided research backed by checked academic sources and APA 7th edition references."
    : "If this was you, no further action is needed. You can continue your study session from your dashboard.";
  const ctaLabel = isSignup ? "Open Dashboard" : "Go to Dashboard";
  const securityNote = isSignup
    ? `If you did not create this account, please reset your password at ${authUrl}.`
    : `If you did not sign in, please reset your password immediately at ${authUrl}.`;

  return {
    from: config.from,
    to: toEmail.trim().toLowerCase(),
    subject,
    text: `${heading}\n\n${bodyPrimary}\n${bodySecondary}\n\n${ctaLabel}: ${dashboardUrl}\n\n${securityNote}`,
    html: renderSabiBrandHtml({
      heading,
      bodyPrimary,
      bodySecondary,
      ctaLabel,
      ctaUrl: dashboardUrl,
      securityNote,
    }),
  };
}

const recordedTestMails: MailPayload[] = [];

export function getRecordedTestMails(): ReadonlyArray<MailPayload> {
  return [...recordedTestMails];
}

export function clearRecordedTestMails(): void {
  recordedTestMails.length = 0;
}

function shouldUseTestMailStub(hasExplicitEnv: boolean): boolean {
  if (process.env.SABI_MAIL_STUB === "true") return true;
  return process.env.NODE_ENV === "test" && !hasExplicitEnv;
}

async function dispatchMail(
  payload: MailPayload,
  config: MailerConfig,
  sendMailFn?: (mail: MailPayload) => Promise<{ messageId?: string }>,
  hasExplicitEnv = false,
): Promise<boolean> {
  if (sendMailFn) {
    try {
      await sendMailFn(payload);
      return true;
    } catch {
      return false;
    }
  }
  if (shouldUseTestMailStub(hasExplicitEnv)) {
    recordedTestMails.push(payload);
    return true;
  }
  if (!config.user || !config.pass) return true;
  try {
    const transporter = createNodemailerTransport(config);
    await transporter.sendMail(payload);
    return true;
  } catch {
    return false;
  }
}

export async function sendAuthSuccessEmail(
  toEmail: string,
  mode: "signup" | "login",
  options?: {
    env?: Record<string, string | undefined>;
    sendMailFn?: (mail: MailPayload) => Promise<{ messageId?: string }>;
  },
): Promise<{ ok: true } | { ok: false; error: string }> {
  const config = getMailerConfig(options?.env);
  const payload = buildAuthSuccessEmail(mode, toEmail, config);
  const sent = await dispatchMail(payload, config, options?.sendMailFn, Boolean(options?.env));
  if (!sent) {
    return { ok: false, error: "Unable to send notification email right now." };
  }
  return { ok: true };
}

export async function sendPasswordResetEmail(
  toEmail: string,
  resetToken: string,
  options?: {
    env?: Record<string, string | undefined>;
    sendMailFn?: (mail: MailPayload) => Promise<{ messageId?: string }>;
  },
): Promise<{ ok: true; resetUrl: string } | { ok: false; error: string }> {
  const config = getMailerConfig(options?.env);
  const resetUrl = buildPasswordResetUrl(config.appUrl, resetToken);
  const payload: MailPayload = {
    from: config.from,
    to: toEmail.trim().toLowerCase(),
    subject: "Reset your Sabi password",
    text: `Use the following link to reset your Sabi password (valid for 15 minutes): ${resetUrl}`,
    html: renderSabiBrandHtml({
      heading: "Reset your Sabi password.",
      bodyPrimary: "We received a request to reset the password for your Sabi account.",
      bodySecondary: "This password reset link is valid for 15 minutes.",
      ctaLabel: "Reset Password",
      ctaUrl: resetUrl,
      securityNote: "If you did not request a password reset, you can safely ignore this email.",
    }),
  };
  const sent = await dispatchMail(payload, config, options?.sendMailFn, Boolean(options?.env));
  if (!sent) {
    return {
      ok: false,
      error: "Unable to send password reset email right now. Please try again shortly.",
    };
  }
  return { ok: true, resetUrl };
}

/**
 * Sends a Sabi Plus payment receipt email to the verified payer address (PRD F12).
 */
export async function sendPaymentReceiptEmail(
  params: {
    toEmail: string;
    planName: string;
    amountMinor: number;
    currency?: string;
    txRef: string;
    paidAt: Date;
  },
  options?: {
    env?: Record<string, string | undefined>;
    sendMailFn?: (mail: MailPayload) => Promise<{ messageId?: string }>;
  },
): Promise<{ ok: true } | { ok: false; error: string }> {
  const config = getMailerConfig(options?.env);
  const payUrl = `${config.appUrl}/pay?tx_ref=${encodeURIComponent(params.txRef)}`;
  const formattedAmount = formatMinorIso(params.amountMinor, params.currency ?? "NGN");
  const payload: MailPayload = {
    from: config.from,
    to: params.toEmail.trim().toLowerCase(),
    subject: `Sabi payment receipt (${formattedAmount})`,
    text: `Thank you for subscribing to ${params.planName}. Amount: ${formattedAmount}. Reference: ${params.txRef}. Date: ${params.paidAt.toISOString()}. View status: ${payUrl}`,
    html: renderSabiBrandHtml({
      heading: "Payment receipt confirmed.",
      bodyPrimary: `Your payment of ${formattedAmount} for ${params.planName} was verified.`,
      bodySecondary: `Reference: ${params.txRef} · Date: ${params.paidAt.toISOString().slice(0, 10)}`,
      ctaLabel: "View Payment Status",
      ctaUrl: payUrl,
      securityNote: "Sabi stores zero card numbers. Contact support if anything looks unexpected.",
    }),
  };
  const sent = await dispatchMail(payload, config, options?.sendMailFn, Boolean(options?.env));
  return sent ? { ok: true } : { ok: false, error: "Unable to send payment receipt email." };
}
