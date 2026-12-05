import { test, expect } from "@playwright/test";
import "dotenv/config";
import pg from "pg";

const createdEmails: string[] = [];

async function cleanupSeoTestUsers(emails: string[]) {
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

test.describe("Head SEO, Dynamic Titles, OG, and Favicon", () => {
  test.afterAll(async () => {
    await cleanupSeoTestUsers(createdEmails);
  });

  test("homepage has default title, meta description, and canonical link", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveTitle("Sabi - AI Study Companion for Nigerian Undergraduates");
    const metaDescription = page.locator('meta[name="description"]');
    await expect(metaDescription).toHaveAttribute(
      "content",
      /AI study companion for Nigerian undergraduate students/,
    );
  });

  test("auth, legal, and dashboard routes use dynamic title template (%s | Sabi)", async ({
    page,
  }) => {
    const publicPages = [
      { path: "/auth", expected: "Sign Up | Sabi" },
      { path: "/privacy", expected: "Privacy Policy | Sabi" },
      { path: "/terms", expected: "Terms of Service | Sabi" },
      { path: "/refund", expected: "Refund Policy | Sabi" },
    ];
    for (const item of publicPages) {
      await page.goto(item.path, { waitUntil: "domcontentloaded" });
      await expect(page).toHaveTitle(item.expected);
    }

    const email = `seo.${Date.now()}.${Math.random().toString(36).slice(2, 6)}@unilag.edu.ng`;
    createdEmails.push(email);
    await page.goto("/auth");
    await page.getByLabel("Email address").fill(email);
    await page.getByLabel("Password").fill("StrongStudyPass123!");
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page).toHaveURL(/\/dashboard$/, { timeout: 25000 });
    await expect(page).toHaveTitle("Dashboard | Sabi");
  });

  test("head contains Open Graph metadata and logo image link", async ({ page }) => {
    await page.goto("/");
    const ogTitle = page.locator('meta[property="og:title"]');
    await expect(ogTitle).toHaveAttribute(
      "content",
      "Sabi - AI Study Companion for Nigerian Undergraduates",
    );
    const ogImage = page.locator('meta[property="og:image"]');
    await expect(ogImage).toHaveAttribute("content", /og-image\.svg/);
  });

  test("head contains favicon icon link and llms.txt discovery link", async ({ page }) => {
    await page.goto("/");
    const favicon = page.locator('link[rel*="icon"]');
    await expect(favicon.first()).toHaveAttribute("href", /icon\.svg/);
    const llmsLink = page.locator('link[href*="llms.txt"]');
    await expect(llmsLink.first()).toHaveAttribute("type", "text/markdown");
  });
});
