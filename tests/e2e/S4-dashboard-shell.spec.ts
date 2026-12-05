import { test, expect, type Page } from "@playwright/test";
import "dotenv/config";
import pg from "pg";

const createdTestEmails: string[] = [];

async function cleanupTestUsers(emails: string[]) {
  if (!process.env.DATABASE_URL || emails.length === 0) return;
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  try {
    await client.connect();
    await client.query("DELETE FROM users WHERE email = ANY($1::text[])", [emails]);
  } catch {
    // Ignore cleanup errors if local PostgreSQL is unavailable
  } finally {
    await client.end().catch(() => undefined);
  }
}

async function signUpToDashboard(page: Page, prefix: string) {
  const email = `${prefix}.${Date.now()}.${Math.random().toString(36).slice(2, 6)}@unilag.edu.ng`;
  createdTestEmails.push(email);
  await page.goto("/auth");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password").fill("StrongStudyPass123!");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/dashboard$/, { timeout: 25000 });
}

test.describe("S4 Dashboard Shell", () => {
  test.afterAll(async () => {
    await cleanupTestUsers(createdTestEmails);
  });

  test("S4 Q3 redirects unauthenticated requests from /dashboard to /auth", async ({ page }) => {
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/auth$/);
  });

  test("S4 renders full sidebar navigation, Energy and streak indicators, and logout for authenticated user", async ({
    page,
  }) => {
    await signUpToDashboard(page, "s4shell");
    const sidebar = page.getByRole("complementary", {
      name: "Dashboard sidebar",
      includeHidden: true,
    });
    await expect(sidebar).toBeAttached();
    await expect(page.getByRole("link", { name: "Sabi Home", includeHidden: true })).toBeAttached();
    await expect(
      page.getByRole("button", { name: "+ New chat", includeHidden: true }),
    ).toBeAttached();
    await expect(page.getByText("[No past chats yet]")).toBeAttached();
    await expect(page.getByText("10 / 10 Energy (Resets 00:00 WAT)")).toBeVisible();
    await expect(page.getByText("0 day streak")).toBeVisible();
    await expect(page.getByRole("link", { name: "Log out", includeHidden: true })).toBeAttached();
  });

  test("S4 F3 F8 supports interactive composer, 2,000-character guard, Research toggle, Low-data toggle, and New chat reset", async ({
    page,
  }) => {
    await signUpToDashboard(page, "s4interact");
    await expect(
      page.getByRole("heading", { name: "How can Sabi help you study today?" }),
    ).toBeVisible();

    await page.getByRole("button", { name: "Research (3 Energy)" }).click();
    await expect(
      page.getByRole("heading", { name: "Research mode: Narrow your project topic" }),
    ).toBeVisible();

    const chatInput = page.getByLabel("Chat question input");
    const sendButton = page.getByRole("button", { name: "Send message" });
    await expect(sendButton).toBeDisabled();

    await chatInput.fill("a".repeat(2000));
    await expect(sendButton).toBeEnabled();
    await chatInput.fill("a".repeat(2001));
    await expect(page.locator('p[role="alert"]')).toContainText("2000 characters or fewer");
    await expect(sendButton).toBeDisabled();

    const menuBtn = page.getByRole("button", { name: "Open sidebar menu" });
    if (await menuBtn.isVisible()) await menuBtn.click();
    await page.getByRole("button", { name: /Low-data:/ }).click();
    await expect(page.getByText("Low-data: Text only")).toBeVisible();

    await page.getByRole("button", { name: "+ New chat", includeHidden: true }).click();
    await expect(chatInput).toHaveValue("");
  });

  test("S4 Q8 collapses sidebar into drawer at 320px width with Escape close and zero horizontal overflow", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await signUpToDashboard(page, "s4mobile");
    const menuBtn = page.getByRole("button", { name: "Open sidebar menu" });
    await expect(menuBtn).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(overflow).toBe(false);

    await menuBtn.click();
    await expect(page.getByRole("complementary", { name: "Dashboard sidebar" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(
      page.getByRole("complementary", { name: "Dashboard sidebar", includeHidden: true }),
    ).not.toBeVisible();
  });
});
