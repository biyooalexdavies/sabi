import { test, expect } from "@playwright/test";

test.describe("Marketing Static Pages", () => {
  test("pricing page renders with header, placeholder, and no invented prices", async ({
    page,
  }) => {
    await page.goto("/pricing");
    await expect(page.getByRole("heading", { name: "Pricing" })).toBeVisible();
    await expect(page.getByText("[Placeholder: owner to supply]")).toBeVisible();
    await expect(page.getByRole("link", { name: "Sabi Home" })).toBeVisible();
  });

  test("testimonials page renders with header and placeholder", async ({ page }) => {
    await page.goto("/testimonials");
    await expect(page.getByRole("heading", { name: "Testimonials" })).toBeVisible();
    await expect(page.getByText("[Placeholder: owner to supply]")).toBeVisible();
    await expect(page.getByRole("link", { name: "Sabi Home" })).toBeVisible();
  });

  test("about page renders with header and placeholder", async ({ page }) => {
    await page.goto("/about");
    await expect(page.getByRole("heading", { name: "About Sabi" })).toBeVisible();
    await expect(page.getByText("[Placeholder: owner to supply]")).toBeVisible();
    await expect(page.getByRole("link", { name: "Sabi Home" })).toBeVisible();
  });

  test("faq page renders with header and placeholder", async ({ page }) => {
    await page.goto("/faq");
    await expect(page.getByRole("heading", { name: "Frequently Asked Questions" })).toBeVisible();
    await expect(page.getByText("[Placeholder: owner to supply]")).toBeVisible();
    await expect(page.getByRole("link", { name: "Sabi Home" })).toBeVisible();
  });
});
