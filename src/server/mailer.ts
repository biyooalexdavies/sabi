import nodemailer from "nodemailer";
import { z } from "zod";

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
    pass: parsed.SMTP_PASS || "",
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
    html: `<p>Use the following link to reset your Sabi password (valid for 15 minutes):</p><p><a href="${resetUrl}">${resetUrl}</a></p>`,
  };

  if (options?.sendMailFn) {
    await options.sendMailFn(payload);
    return { ok: true, resetUrl };
  }

  if (!config.user || !config.pass) {
    return { ok: true, resetUrl };
  }

  try {
    const transporter = createNodemailerTransport(config);
    await transporter.sendMail(payload);
    return { ok: true, resetUrl };
  } catch {
    return {
      ok: false,
      error: "Unable to send password reset email right now. Please try again shortly.",
    };
  }
}
