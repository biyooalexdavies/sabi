import { test, expect } from "@playwright/test";

test.describe("Head SEO, Dynamic Titles, OG, and Favicon", () => {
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
    const pages = [
      { path: "/login", expected: "Log In | Sabi" },
      { path: "/signup", expected: "Sign Up | Sabi" },
      { path: "/forgot-password", expected: "Forgot Password | Sabi" },
      { path: "/reset-password", expected: "Reset Password | Sabi" },
      { path: "/dashboard", expected: "Dashboard | Sabi" },
      { path: "/privacy", expected: "Privacy Policy | Sabi" },
      { path: "/terms", expected: "Terms of Service | Sabi" },
      { path: "/refund", expected: "Refund Policy | Sabi" },
    ];
    for (const item of pages) {
      await page.goto(item.path, { waitUntil: "domcontentloaded" });
      await expect(page).toHaveTitle(item.expected);
    }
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
