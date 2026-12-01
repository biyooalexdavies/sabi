import { describe, it, expect, beforeEach } from "vitest";
import {
  signupUser,
  loginUser,
  logoutSession,
  verifySessionToken,
  verifyActiveSession,
  issuePasswordResetToken,
  verifyPasswordResetToken,
  createInMemoryUserStore,
  type UserStore,
} from "@/server/auth";
import { clearRecordedLogs, getRecordedLogs } from "@/server/logger";
import { clearRecordedTestMails, getRecordedTestMails, type MailPayload } from "@/server/mailer";

describe("F1 Sign-up and Login Server Logic", () => {
  let store: UserStore;

  beforeEach(() => {
    store = createInMemoryUserStore();
    clearRecordedLogs();
    clearRecordedTestMails();
  });

  it("F1 creates a new user account, hashes the password, persists a Session record, and logs no PII", async () => {
    let currentTime = new Date("2026-11-30T12:00:00.000Z");
    const now = () => currentTime;
    const plantedEmail = "chiamaka.planted@unilag.edu.ng";
    const result = await signupUser(
      { email: plantedEmail, password: "StrongPassword123" },
      { store, now },
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.user.email).toBe(plantedEmail);
      const stored = await store.findByEmail(plantedEmail);
      expect(stored).not.toBeNull();
      expect(stored?.passwordHash).not.toContain("StrongPassword123");
      expect(verifySessionToken(result.sessionToken)).toBe(result.user.id);
      expect(
        await verifyActiveSession(result.sessionToken, { store, now, trackActivity: true }),
      ).toBe(result.user.id);

      const mails = getRecordedTestMails();
      expect(mails).toHaveLength(1);
      expect(mails[0]?.to).toBe(plantedEmail);
      expect(mails[0]?.subject).toBe("Welcome to Sabi — Your account is ready");

      const activities = await store.listUserActivities(result.user.id);
      expect(activities.map((a) => a.action)).toEqual(["signup", "session_active"]);

      currentTime = new Date("2027-01-01T12:00:00.000Z");
      expect(await verifyActiveSession(result.sessionToken, { store, now })).toBeNull();
    }
    const serializedLogs = JSON.stringify(getRecordedLogs());
    expect(serializedLogs).not.toContain(plantedEmail);
    expect(serializedLogs).not.toContain("StrongPassword123");
  });

  it("F1 logs in an existing user, creates an active Session, and rejects duplicate sign-ups or wrong passwords", async () => {
    await signupUser({ email: "tunde@covenant.edu.ng", password: "CorrectPassword123" }, { store });

    const duplicate = await signupUser(
      { email: "tunde@covenant.edu.ng", password: "AnotherPassword123" },
      { store },
    );
    expect(duplicate.ok).toBe(false);
    if (!duplicate.ok) {
      expect(duplicate.error).toContain("log in");
    }

    const wrongPass = await loginUser(
      { email: "tunde@covenant.edu.ng", password: "WrongPassword999" },
      { store },
    );
    expect(wrongPass.ok).toBe(false);
    if (!wrongPass.ok) {
      expect(wrongPass.error).toContain("try again");
    }

    const retrySuccess = await loginUser(
      { email: "tunde@covenant.edu.ng", password: "CorrectPassword123" },
      { store },
    );
    expect(retrySuccess.ok).toBe(true);
    if (retrySuccess.ok) {
      expect(await verifyActiveSession(retrySuccess.sessionToken, { store })).toBe(
        retrySuccess.user.id,
      );
      await logoutSession(retrySuccess.sessionToken, { store });
      expect(await verifyActiveSession(retrySuccess.sessionToken, { store })).toBeNull();
      const activities = await store.listUserActivities(retrySuccess.user.id);
      expect(activities.map((a) => a.action)).toEqual(["signup", "login", "logout"]);
    }
  });

  it("F1 Q3 locks the account for 15 minutes after 5 failed login attempts and unlocks after 15 minutes", async () => {
    let currentTime = new Date("2026-11-30T12:00:00.000Z");
    const now = () => currentTime;

    await signupUser({ email: "aisha@abu.edu.ng", password: "CorrectPassword123" }, { store, now });

    for (let i = 1; i <= 4; i++) {
      const attempt = await loginUser(
        { email: "aisha@abu.edu.ng", password: "WrongPassword" },
        { store, now },
      );
      expect(attempt.ok).toBe(false);
      if (!attempt.ok) {
        expect(attempt.error).toContain("try again");
      }
    }

    const fifthAttempt = await loginUser(
      { email: "aisha@abu.edu.ng", password: "WrongPassword" },
      { store, now },
    );
    expect(fifthAttempt.ok).toBe(false);
    if (!fifthAttempt.ok) {
      expect(fifthAttempt.error).toContain("15 minutes");
    }

    currentTime = new Date("2026-11-30T12:14:59.000Z");
    const lockedAttempt = await loginUser(
      { email: "aisha@abu.edu.ng", password: "CorrectPassword123" },
      { store, now },
    );
    expect(lockedAttempt.ok).toBe(false);

    currentTime = new Date("2026-11-30T12:15:01.000Z");
    const unlockedAttempt = await loginUser(
      { email: "aisha@abu.edu.ng", password: "CorrectPassword123" },
      { store, now },
    );
    expect(unlockedAttempt.ok).toBe(true);
  });

  it("F1 Q13 validates schema boundaries and issues/verifies one-time PasswordResetToken records", async () => {
    let currentTime = new Date("2026-11-30T12:00:00.000Z");
    const now = () => currentTime;

    const tooShort = await signupUser(
      { email: "student@unn.edu.ng", password: "1234567" },
      { store, now },
    );
    expect(tooShort.ok).toBe(false);
    if (!tooShort.ok) {
      expect(tooShort.error).toContain("8 characters");
    }

    const exactMin = await signupUser(
      { email: "student@unn.edu.ng", password: "12345678" },
      { store, now },
    );
    expect(exactMin.ok).toBe(true);

    const issued = await issuePasswordResetToken("student@unn.edu.ng", { store, now });
    expect(issued.ok).toBe(true);
    if (issued.ok) {
      expect(issued.token).toMatch(/^[a-f0-9]{64}$/);
      const firstVerify = await verifyPasswordResetToken("student@unn.edu.ng", issued.token, {
        store,
        now,
      });
      expect(firstVerify.ok).toBe(true);

      const replayVerify = await verifyPasswordResetToken("student@unn.edu.ng", issued.token, {
        store,
        now,
      });
      expect(replayVerify.ok).toBe(false);
    }
  });

  it("F1 dispatches welcome email immediately after user creation without blocking on slow or failing SMTP", async () => {
    const dispatched: MailPayload[] = [];
    const scheduledTasks: Promise<unknown>[] = [];
    let releaseMail!: () => void;
    const pendingMail = new Promise<{ messageId?: string }>((resolve) => {
      releaseMail = () => resolve({ messageId: "msg_delayed" });
    });

    const slowSignup = await signupUser(
      { email: "ada.slow@oauife.edu.ng", password: "StrongPassword123!" },
      {
        store,
        sendMailFn: async (mail) => {
          dispatched.push(mail);
          return pendingMail;
        },
        waitUntil: (task) => {
          scheduledTasks.push(task);
        },
      },
    );
    expect(slowSignup.ok).toBe(true);
    expect(dispatched).toHaveLength(1);
    expect(dispatched[0]?.to).toBe("ada.slow@oauife.edu.ng");
    expect(scheduledTasks).toHaveLength(1);
    releaseMail();
    await Promise.all(scheduledTasks);

    const failingSignup = await signupUser(
      { email: "bode.fail@uniben.edu.ng", password: "StrongPassword123!" },
      {
        store,
        sendMailFn: async (mail) => {
          dispatched.push(mail);
          throw new Error("SMTP timeout");
        },
        waitUntil: (task) => {
          scheduledTasks.push(task);
        },
      },
    );
    expect(failingSignup.ok).toBe(true);
    await Promise.all(scheduledTasks);

    const duplicate = await signupUser(
      { email: "ada.slow@oauife.edu.ng", password: "StrongPassword123!" },
      {
        store,
        sendMailFn: async (mail) => {
          dispatched.push(mail);
          return { messageId: "should_not_send" };
        },
      },
    );
    expect(duplicate.ok).toBe(false);
    expect(dispatched).toHaveLength(2);
  });
});
