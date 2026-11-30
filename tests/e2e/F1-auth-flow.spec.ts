import { test, expect } from "@playwright/test";

test.describe("F1 Sign-up and Login End-to-End Flow", () => {
  test("F1 creates an account on /auth and redirects to /dashboard", async ({ page }) => {
    const uniqueEmail = `student.${Date.now()}.${Math.random().toString(36).slice(2, 6)}@unilag.edu.ng`;
    await page.goto("/auth");
    await page.getByLabel("Email address").fill(uniqueEmail);
    await page.getByLabel("Password").fill("StrongStudyPass123");
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page).toHaveURL(/\/dashboard$/, { timeout: 15000 });
  });

  test("F1 logs in an existing user and allows retry after a wrong password with Q13 error alert", async ({
    page,
  }) => {
    const uniqueEmail = `login.${Date.now()}.${Math.random().toString(36).slice(2, 6)}@ui.edu.ng`;
    await page.goto("/auth");
    await page.getByLabel("Email address").fill(uniqueEmail);
    await page.getByLabel("Password").fill("CorrectPassword123");
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page).toHaveURL(/\/dashboard$/, { timeout: 15000 });

    await page.goto("/auth");
    await page.getByRole("button", { name: "Log in" }).click();
    await page.getByLabel("Email address").fill(uniqueEmail);
    await page.getByLabel("Password").fill("WrongPassword000");
    await page.getByRole("button", { name: "Continue with Email" }).click();

    const alert = page.getByRole("main").getByRole("alert");
    await expect(alert).toBeVisible({ timeout: 15000 });
    await expect(alert).toContainText("try again");

    await page.getByLabel("Password").fill("CorrectPassword123");
    await page.getByRole("button", { name: "Continue with Email" }).click();
    await expect(page).toHaveURL(/\/dashboard$/, { timeout: 15000 });
  });
});
