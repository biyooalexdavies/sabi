import { test, expect } from "@playwright/test";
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

test.describe("F12 S10 Payment Flow (Guest and Logged-in)", () => {
  test.afterAll(async () => {
    await cleanupUsers(createdEmails);
  });

  test("F12 allows a non-logged-in user to select Weekly ₦3,000 or Monthly ₦12,000 and reach payment checkout", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto("/pay");

    await expect(page.getByRole("heading", { name: "Subscribe to Sabi Plus" })).toBeVisible();
    await expect(page.getByText(/Guest checkout supported/i)).toBeVisible();
    await expect(page.getByRole("button", { name: /Sabi Plus Weekly/i })).toBeVisible();
    await expect(page.getByRole("button", { name: /Sabi Plus Monthly/i })).toBeVisible();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(overflow).toBe(false);

    await page.route("**/api/payments**", async (route) => {
      if (route.request().method() === "POST") {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            ok: true,
            txRef: "SABI-MONTHLY-e2e",
            paymentUrl:
              "http://localhost:3000/pay?tx_ref=SABI-MONTHLY-e2e&status=successful&tx_ref=SABI-MONTHLY-e2e&transaction_id=8801",
            amountMinor: 1200000,
            currency: "NGN",
            planCode: "monthly",
          }),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          ok: true,
          status: "successful",
          txRef: "SABI-MONTHLY-e2e",
          planCode: "monthly",
          amountMinor: 1200000,
          currency: "NGN",
          plusActivated: false,
          plusExpiresAt: null,
        }),
      });
    });

    await page.getByRole("button", { name: /Sabi Plus Monthly/i }).click();
    await page.getByLabel("Email address for receipt").fill("guest.buyer@unilag.edu.ng");
    await page.getByRole("button", { name: /Pay ₦12,000 with Flutterwave/i }).click();

    await expect(page.getByText("Payment Confirmed")).toBeVisible({ timeout: 15000 });
    await expect(page.getByText(/^Reference: SABI-MONTHLY-e2e · Amount: ₦12,000$/)).toBeVisible();
  });

  test("F12 pre-fills email for a logged-in student navigating from Dashboard Energy & Plan", async ({
    page,
  }) => {
    const email = `payacct.${Date.now()}@unilag.edu.ng`;
    createdEmails.push(email);

    await page.goto("/auth");
    await page.getByLabel("Email address").fill(email);
    await page.getByLabel("Password").fill("StrongPayPass123!");
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page).toHaveURL(/\/dashboard$/, { timeout: 25000 });

    const menuBtn = page.getByRole("button", { name: "Open sidebar menu" });
    if (await menuBtn.isVisible()) await menuBtn.click();
    await page.getByRole("button", { name: "Energy & Plan" }).click();
    await page.getByRole("link", { name: "Upgrade to Sabi Plus" }).click();

    await expect(page).toHaveURL(/\/pay$/);
    await expect(page.getByLabel("Email address for receipt")).toHaveValue(email);
    await expect(page.getByRole("link", { name: "Back to Dashboard" })).toBeVisible();
  });
});
