import { test, expect } from "@playwright/test";

test.describe("Single Auth Page Conditional Forms", () => {
  test("renders signup form by default on /auth without Google auth, age bands, or shared phone", async ({
    page,
  }) => {
    await page.goto("/auth");
    expect(new URL(page.url()).pathname).toBe("/auth");
    await expect(page.getByRole("heading", { name: "Create your account" })).toBeVisible();
    const emailInput = page.getByLabel("Email address");
    await expect(emailInput).toBeVisible();
    await emailInput.focus();
    await expect(emailInput).toHaveCSS("outline-style", "solid");
    await expect(emailInput).toHaveCSS("outline-width", "2px");
    await expect(emailInput).toHaveCSS("border-top-color", "rgba(0, 0, 0, 0)");
    await expect(page.getByRole("button", { name: "Create account" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Continue with Google" })).toHaveCount(0);
    await expect(page.getByText("Age band (PRD F24)")).toHaveCount(0);
    await expect(page.getByLabel(/Shared phone/)).toHaveCount(0);
  });

  test("conditionally switches to login form on /auth without changing URL", async ({ page }) => {
    await page.goto("/auth");
    await page.getByRole("button", { name: "Log in" }).click();
    expect(new URL(page.url()).pathname).toBe("/auth");
    await expect(page.getByRole("heading", { name: "Log in" })).toBeVisible();
    await expect(page.getByLabel("Email address")).toBeVisible();
    await expect(page.getByRole("button", { name: "Continue with Email" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Continue with Google" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Forgot password?" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Sign up" })).toBeVisible();
  });

  test("conditionally switches to forgot password form on /auth without changing URL", async ({
    page,
  }) => {
    await page.goto("/auth");
    await page.getByRole("button", { name: "Log in" }).click();
    await page.getByRole("button", { name: "Forgot password?" }).click();
    expect(new URL(page.url()).pathname).toBe("/auth");
    await expect(page.getByRole("heading", { name: "Forgot password" })).toBeVisible();
    await expect(page.getByLabel("Email address")).toBeVisible();
    await expect(page.getByRole("button", { name: "Send reset link" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Log in" })).toBeVisible();
  });

  test("conditionally switches to reset password form on /auth without changing URL", async ({
    page,
  }) => {
    await page.goto("/auth");
    await page.getByRole("button", { name: "Log in" }).click();
    await page.getByRole("button", { name: "Forgot password?" }).click();
    await page.getByRole("button", { name: "Reset password" }).click();
    expect(new URL(page.url()).pathname).toBe("/auth");
    await expect(page.getByRole("heading", { name: "Reset password" })).toBeVisible();
    await expect(page.getByLabel("New password", { exact: true })).toBeVisible();
    await expect(page.getByLabel("Confirm new password")).toBeVisible();
    await expect(page.getByRole("button", { name: "Reset password" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Back to login" })).toBeVisible();
  });
});
