import { test, expect, type Page } from "@playwright/test";
import "dotenv/config";
import pg from "pg";

const createdEmails: string[] = [];

async function cleanupUsers(emails: string[]) {
  if (!process.env.DATABASE_URL || emails.length === 0) return;
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  try {
    await client.connect();
    await client.query("DELETE FROM users WHERE email = ANY($1::text[])", [emails]);
  } catch {
    // Ignore DB cleanup if PostgreSQL is offline
  } finally {
    await client.end().catch(() => undefined);
  }
}

async function signUpToDashboard(page: Page, prefix: string) {
  const email = `${prefix}.${Date.now()}.${Math.random().toString(36).slice(2, 6)}@unilag.edu.ng`;
  createdEmails.push(email);
  await page.goto("/auth");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password").fill("StrongGracePass123!");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/dashboard$/, { timeout: 25000 });
}

test.describe("F12 3-Day Grace Period Banner & Cancellation Flow", () => {
  test.afterAll(async () => {
    await cleanupUsers(createdEmails);
  });

  test("shows persistent grace period banner across dashboard views with Update payment CTA", async ({
    page,
  }) => {
    await page.route("**/api/payments/subscription", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          ok: true,
          plusStatus: {
            active: true,
            tier: "grace",
            inGracePeriod: true,
            autoRenew: true,
            plusExpiresAt: "2026-12-15T00:00:00.000Z",
            cancelledAt: null,
            graceEndsAt: "2026-12-18T00:00:00.000Z",
          },
        }),
      });
    });

    await signUpToDashboard(page, "f12grace");
    const banner = page.getByRole("alert").filter({ hasText: /3-day grace period/i });
    await expect(banner).toBeVisible();
    await expect(banner).toContainText("2026-12-18");
    await expect(banner.getByRole("link", { name: "Update payment" })).toHaveAttribute(
      "href",
      "/pay",
    );

    const menuBtn = page.getByRole("button", { name: "Open sidebar menu" });
    if (await menuBtn.isVisible()) await menuBtn.click();
    await page.getByRole("button", { name: "History" }).click();
    await expect(banner).toBeVisible();
  });

  test("cancels auto-renewal in Energy & Plan and shows when the Sabi Plus plan ends", async ({
    page,
  }) => {
    let autoRenew = true;
    await page.route("**/api/payments/subscription", async (route) => {
      if (route.request().method() === "POST") {
        autoRenew = false;
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            ok: true,
            autoRenew: false,
            endsAt: "2027-01-15T00:00:00.000Z",
          }),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          ok: true,
          plusStatus: {
            active: true,
            tier: "plus",
            inGracePeriod: false,
            autoRenew,
            plusExpiresAt: "2027-01-15T00:00:00.000Z",
            cancelledAt: autoRenew ? null : "2026-12-15T00:00:00.000Z",
            graceEndsAt: null,
          },
        }),
      });
    });

    await signUpToDashboard(page, "f12cancel");
    const menuBtn = page.getByRole("button", { name: "Open sidebar menu" });
    if (await menuBtn.isVisible()) await menuBtn.click();
    await page.getByRole("button", { name: "Energy & Plan" }).click();

    await page.getByRole("button", { name: "Cancel auto-renewal" }).click();
    await expect(
      page
        .getByText(/Auto-renewal (is off|disabled)\. Your Sabi Plus plan ends on 2027-01-15\./i)
        .first(),
    ).toBeVisible();
  });
});
