import { test, expect, type Page } from "@playwright/test";

async function openNavIfMobile(page: Page) {
  const menuBtn = page.getByRole("button", { name: "Toggle navigation menu" });
  if (await menuBtn.isVisible()) {
    await menuBtn.click();
  }
}

test.describe("Marketing Conditional Views on Home Page", () => {
  test("pricing view renders conditionally on root page when clicking pricing link", async ({
    page,
  }) => {
    await page.goto("/");
    await openNavIfMobile(page);
    const pricingBtn = page.getByRole("button", { name: "Pricing" });
    await pricingBtn.click();
    expect(new URL(page.url()).pathname).toBe("/");
    await expect(page.getByRole("heading", { name: "Pricing" })).toBeVisible();
    await expect(page.getByText("[Placeholder: owner to supply]")).toBeVisible();
    await expect(page).toHaveTitle(/Sabi/);
    await openNavIfMobile(page);
    await expect(pricingBtn).toHaveCSS("background-color", "rgb(0, 0, 0)");
    await expect(pricingBtn).toHaveCSS("color", "rgb(255, 255, 255)");
    await expect(pricingBtn).toHaveCSS("text-decoration-line", "none");
  });

  test("testimonials view renders conditionally on root page when clicking testimonials link", async ({
    page,
  }) => {
    await page.goto("/");
    await openNavIfMobile(page);
    await page.getByRole("button", { name: "Testimonials" }).click();
    expect(new URL(page.url()).pathname).toBe("/");
    await expect(page.getByRole("heading", { name: "Testimonials" })).toBeVisible();
    await expect(page.getByText("[Placeholder: owner to supply]")).toBeVisible();
    await expect(page).toHaveTitle(/Sabi/);
  });

  test("about view renders conditionally on root page when clicking about link", async ({
    page,
  }) => {
    await page.goto("/");
    await openNavIfMobile(page);
    await page.getByRole("button", { name: "About" }).click();
    expect(new URL(page.url()).pathname).toBe("/");
    await expect(page.getByRole("heading", { name: "About Sabi" })).toBeVisible();
    await expect(page.getByText("[Placeholder: owner to supply]")).toBeVisible();
    await expect(page).toHaveTitle(/Sabi/);
  });

  test("faq view renders conditionally on root page when clicking faq link", async ({ page }) => {
    await page.goto("/");
    await openNavIfMobile(page);
    await page.getByRole("button", { name: "FAQ" }).click();
    expect(new URL(page.url()).pathname).toBe("/");
    await expect(page.getByRole("heading", { name: "Frequently Asked Questions" })).toBeVisible();
    await expect(page.getByText("[Placeholder: owner to supply]")).toBeVisible();
    await expect(page).toHaveTitle(/Sabi/);
  });
});
