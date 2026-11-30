import { describe, it, expect, beforeEach } from "vitest";
import {
  signupUser,
  loginUser,
  verifySessionToken,
  createInMemoryUserStore,
  type UserStore,
} from "@/server/auth";
import { clearRecordedLogs, getRecordedLogs } from "@/server/logger";

describe("F1 Sign-up and Login Server Logic", () => {
  let store: UserStore;

  beforeEach(() => {
    store = createInMemoryUserStore();
    clearRecordedLogs();
  });

  it("F1 creates a new user account, hashes the password, and returns a valid session token without logging PII", async () => {
    const plantedEmail = "chiamaka.planted@unilag.edu.ng";
    const result = await signupUser(
      { email: plantedEmail, password: "StrongPassword123" },
      { store },
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.user.email).toBe(plantedEmail);
      const stored = await store.findByEmail(plantedEmail);
      expect(stored).not.toBeNull();
      expect(stored?.passwordHash).not.toContain("StrongPassword123");
      const verifiedUserId = verifySessionToken(result.sessionToken);
      expect(verifiedUserId).toBe(result.user.id);
    }
    const serializedLogs = JSON.stringify(getRecordedLogs());
    expect(serializedLogs).not.toContain(plantedEmail);
    expect(serializedLogs).not.toContain("StrongPassword123");
  });

  it("F1 logs in an existing user and rejects duplicate sign-ups or wrong passwords with Q13 actionable errors", async () => {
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

  it("F1 Q13 validates schema boundaries for email and password length (7 fail vs 8 pass)", async () => {
    const tooShort = await signupUser(
      { email: "student@unn.edu.ng", password: "1234567" },
      { store },
    );
    expect(tooShort.ok).toBe(false);
    if (!tooShort.ok) {
      expect(tooShort.error).toContain("8 characters");
    }

    const exactMin = await signupUser(
      { email: "student@unn.edu.ng", password: "12345678" },
      { store },
    );
    expect(exactMin.ok).toBe(true);
  });
});
