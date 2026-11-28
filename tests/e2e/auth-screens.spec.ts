import { test, expect } from "@playwright/test";

test.describe("Authentication Screens", () => {
  test("login page renders inert email and links without Google auth", async ({ page }) => {
    await page.goto("/login");
    await expect(page.getByRole("heading", { name: "Log in" })).toBeVisible();
    const emailInput = page.getByLabel("Email address");
    await expect(emailInput).toBeVisible();
    await emailInput.focus();
    await expect(emailInput).toHaveCSS("outline-style", "solid");
    await expect(emailInput).toHaveCSS("outline-width", "2px");
    await expect(emailInput).toHaveCSS("border-top-color", "rgba(0, 0, 0, 0)");
    await expect(page.getByRole("button", { name: "Continue with Email" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Continue with Google" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Forgot password?" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Sign up" })).toBeVisible();
  });

  test("signup page renders inert email and submit button without Google auth, age bands, or shared phone option", async ({
    page,
  }) => {
    await page.goto("/signup");
    await expect(page.getByRole("heading", { name: "Create your account" })).toBeVisible();
    await expect(page.getByLabel("Email address")).toBeVisible();
    await expect(page.getByRole("button", { name: "Create account" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Continue with Google" })).toHaveCount(0);
    await expect(page.getByText("Age band (PRD F24)")).toHaveCount(0);
    await expect(page.getByLabel("Under 16")).toHaveCount(0);
    await expect(page.getByLabel("16 to 17")).toHaveCount(0);
    await expect(page.getByLabel("18 and over")).toHaveCount(0);
    await expect(page.getByLabel(/Shared phone/)).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Log in" })).toBeVisible();
  });

  test("forgot password page renders inert email and submit button", async ({ page }) => {
    await page.goto("/forgot-password");
    await expect(page.getByRole("heading", { name: "Forgot password" })).toBeVisible();
    await expect(page.getByLabel("Email address")).toBeVisible();
    await expect(page.getByRole("button", { name: "Send reset link" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Log in" })).toBeVisible();
  });

  test("reset password page renders inert password inputs and submit button", async ({ page }) => {
    await page.goto("/reset-password");
    await expect(page.getByRole("heading", { name: "Reset password" })).toBeVisible();
    await expect(page.getByLabel("New password", { exact: true })).toBeVisible();
    await expect(page.getByLabel("Confirm new password")).toBeVisible();
    await expect(page.getByRole("button", { name: "Reset password" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Back to login" })).toBeVisible();
  });
});
