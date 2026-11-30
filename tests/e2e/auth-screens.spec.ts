import { test, expect } from "@playwright/test";

test.describe("Single Auth Page Conditional Forms", () => {
  test("renders signup form by default on /auth with accessible form landmark, autocomplete, and tap targets", async ({
    page,
  }) => {
    await page.goto("/auth");
    expect(new URL(page.url()).pathname).toBe("/auth");
    const heading = page.getByRole("heading", { name: "Create your account" });
    await expect(heading).toBeVisible();
    await expect(heading).toHaveAttribute("aria-live", "polite");
    await expect(page.getByRole("form", { name: "Create your account" })).toBeVisible();

    const emailInput = page.getByLabel("Email address");
    await expect(emailInput).toBeVisible();
    await expect(emailInput).toBeFocused();
    await expect(emailInput).toHaveAttribute("autocomplete", "email");
    await expect(emailInput).toHaveCSS("outline-style", "solid");
    await expect(emailInput).toHaveCSS("outline-width", "2px");
    await expect(emailInput).toHaveCSS("border-top-color", "rgba(0, 0, 0, 0)");

    const passwordInput = page.getByLabel("Password");
    await expect(passwordInput).toBeVisible();
    await expect(passwordInput).toHaveAttribute("autocomplete", "new-password");

    const loginSwitchBtn = page.getByRole("button", { name: "Log in" });
    await expect(loginSwitchBtn).toHaveCSS("min-height", "44px");
    const createAccountBtn = page.getByRole("button", { name: "Create account" });
    await expect(createAccountBtn).toBeVisible();
    await expect(createAccountBtn).toBeDisabled();
    await expect(createAccountBtn).toHaveCSS("cursor", "not-allowed");
    await expect(createAccountBtn).toHaveCSS("opacity", "0.4");
    await expect(page.getByRole("button", { name: "Continue with Google" })).toHaveCount(0);
    await expect(page.getByText("Age band (PRD F24)")).toHaveCount(0);
    await expect(page.getByLabel(/Shared phone/)).toHaveCount(0);
  });

  test("conditionally switches to login form on /auth without changing URL", async ({ page }) => {
    await page.goto("/auth");
    await page.getByRole("button", { name: "Log in" }).click();
    expect(new URL(page.url()).pathname).toBe("/auth");
    await expect(page.getByRole("heading", { name: "Log in" })).toBeVisible();
    await expect(page.getByRole("form", { name: "Log in" })).toBeVisible();
    const emailInput = page.getByLabel("Email address");
    await expect(emailInput).toBeVisible();
    await expect(emailInput).toBeFocused();
    await expect(emailInput).toHaveAttribute("autocomplete", "email");
    const passwordInput = page.getByLabel("Password");
    await expect(passwordInput).toBeVisible();
    await expect(passwordInput).toHaveAttribute("autocomplete", "current-password");
    const continueWithEmailBtn = page.getByRole("button", { name: "Continue with Email" });
    await expect(continueWithEmailBtn).toBeVisible();
    await expect(continueWithEmailBtn).toBeDisabled();
    await expect(continueWithEmailBtn).toHaveCSS("cursor", "not-allowed");
    await expect(continueWithEmailBtn).toHaveCSS("opacity", "0.4");
    await expect(page.getByRole("button", { name: "Continue with Google" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Forgot password?" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Sign up" })).toBeVisible();
  });

  test("conditionally switches to forgot password form on /auth with aria-describedby without changing URL", async ({
    page,
  }) => {
    await page.goto("/auth");
    await page.getByRole("button", { name: "Log in" }).click();
    await page.getByRole("button", { name: "Forgot password?" }).click();
    expect(new URL(page.url()).pathname).toBe("/auth");
    await expect(page.getByRole("heading", { name: "Forgot password" })).toBeVisible();
    await expect(page.getByRole("form", { name: "Forgot password" })).toBeVisible();
    const emailInput = page.getByLabel("Email address");
    await expect(emailInput).toBeVisible();
    await expect(emailInput).toBeFocused();
    await expect(emailInput).toHaveAttribute("aria-describedby", "forgot-email-hint");
    await expect(emailInput).toHaveAttribute("autocomplete", "email");
    await expect(page.getByRole("button", { name: "Send reset link" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Log in" })).toBeVisible();
  });

  test("conditionally switches to reset password form on /auth with new-password autocomplete without changing URL", async ({
    page,
  }) => {
    await page.goto("/auth");
    await page.getByRole("button", { name: "Log in" }).click();
    await page.getByRole("button", { name: "Forgot password?" }).click();
    await page.getByRole("button", { name: "Reset password" }).click();
    expect(new URL(page.url()).pathname).toBe("/auth");
    await expect(page.getByRole("heading", { name: "Reset password" })).toBeVisible();
    await expect(page.getByRole("form", { name: "Reset password" })).toBeVisible();
    const newPasswordInput = page.getByLabel("New password", { exact: true });
    const confirmPasswordInput = page.getByLabel("Confirm new password");
    await expect(newPasswordInput).toBeVisible();
    await expect(newPasswordInput).toBeFocused();
    await expect(newPasswordInput).toHaveAttribute("autocomplete", "new-password");
    await expect(confirmPasswordInput).toBeVisible();
    await expect(confirmPasswordInput).toHaveAttribute("autocomplete", "new-password");
    await expect(page.getByRole("button", { name: "Reset password" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Back to login" })).toBeVisible();
  });
});
