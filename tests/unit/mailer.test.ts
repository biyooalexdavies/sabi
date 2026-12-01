import { describe, it, expect } from "vitest";
import {
  getMailerConfig,
  buildPasswordResetUrl,
  sendPasswordResetEmail,
  sendAuthSuccessEmail,
} from "@/server/mailer";

describe("Nodemailer Mailer Configuration and Password Reset Email", () => {
  it("parses SMTP and APP_URL environment variables with sensible defaults", () => {
    const config = getMailerConfig({
      SMTP_HOST: "smtp.example.com",
      SMTP_PORT: "465",
      SMTP_SECURE: "true",
      SMTP_USER: "mailer@example.com",
      SMTP_PASS: "app-password",
      SMTP_FROM: "Sabi <no-reply@sabi.edu.ng>",
      APP_URL: "https://sabi.edu.ng/",
    });

    expect(config.host).toBe("smtp.example.com");
    expect(config.port).toBe(465);
    expect(config.secure).toBe(true);
    expect(config.user).toBe("mailer@example.com");
    expect(config.from).toBe("Sabi <no-reply@sabi.edu.ng>");
    expect(config.appUrl).toBe("https://sabi.edu.ng");
  });

  it("builds a password reset URL and dispatches email through the configured transport", async () => {
    const sentMessages: Array<{
      from: string;
      to: string;
      subject: string;
      text: string;
      html: string;
    }> = [];

    const url = buildPasswordResetUrl("https://sabi.edu.ng", "tok_12345");
    expect(url).toBe("https://sabi.edu.ng/auth?view=reset-password&token=tok_12345");

    const result = await sendPasswordResetEmail("student@unilag.edu.ng", "tok_12345", {
      env: {
        SMTP_HOST: "smtp.example.com",
        SMTP_PORT: "587",
        SMTP_SECURE: "false",
        SMTP_USER: "mailer@example.com",
        SMTP_PASS: "secret",
        SMTP_FROM: "Sabi <no-reply@sabi.edu.ng>",
        APP_URL: "https://sabi.edu.ng",
      },
      sendMailFn: async (mailOptions) => {
        sentMessages.push(mailOptions);
        return { messageId: "msg_1" };
      },
    });

    expect(result.ok).toBe(true);
    expect(sentMessages).toHaveLength(1);
    expect(sentMessages[0]?.to).toBe("student@unilag.edu.ng");
    expect(sentMessages[0]?.text).toContain("tok_12345");
  });

  it("drafts and sends a brand-consistent welcome email upon successful sign-up", async () => {
    const sentMessages: Array<{
      from: string;
      to: string;
      subject: string;
      text: string;
      html: string;
    }> = [];

    const result = await sendAuthSuccessEmail("student@unilag.edu.ng", "signup", {
      env: {
        SMTP_FROM: "Sabi <no-reply@sabi.edu.ng>",
        APP_URL: "https://sabi.edu.ng",
      },
      sendMailFn: async (mail) => {
        sentMessages.push(mail);
        return { messageId: "msg_signup" };
      },
    });

    expect(result.ok).toBe(true);
    expect(sentMessages).toHaveLength(1);
    expect(sentMessages[0]?.subject).toBe("Welcome to Sabi — Your account is ready");
    expect(sentMessages[0]?.text).toContain("Your Sabi account has been created");
    expect(sentMessages[0]?.text).toContain("https://sabi.edu.ng/dashboard");
    expect(sentMessages[0]?.html).toContain("#000000");
    expect(sentMessages[0]?.html).toContain("#ffffff");
  });

  it("drafts and sends a brand-consistent sign-in notification email upon successful login", async () => {
    const sentMessages: Array<{
      from: string;
      to: string;
      subject: string;
      text: string;
      html: string;
    }> = [];

    const result = await sendAuthSuccessEmail("student@unilag.edu.ng", "login", {
      env: {
        SMTP_FROM: "Sabi <no-reply@sabi.edu.ng>",
        APP_URL: "https://sabi.edu.ng",
      },
      sendMailFn: async (mail) => {
        sentMessages.push(mail);
        return { messageId: "msg_login" };
      },
    });

    expect(result.ok).toBe(true);
    expect(sentMessages).toHaveLength(1);
    expect(sentMessages[0]?.subject).toBe("New sign-in to your Sabi account");
    expect(sentMessages[0]?.text).toContain("Your Sabi account was just accessed");
    expect(sentMessages[0]?.text).toContain("https://sabi.edu.ng/auth");
    expect(sentMessages[0]?.html).toContain("Go to Dashboard");
  });
});
