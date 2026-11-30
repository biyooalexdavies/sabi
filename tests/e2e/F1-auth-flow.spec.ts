import { test, expect } from "@playwright/test";

test.describe("F1 Sign-up and Login End-to-End Flow", () => {
  test("F1 shows inline email and password validation while typing, hides when valid, and creates account", async ({
    page,
  }) => {
    const uniqueEmail = `student.${Date.now()}.${Math.random().toString(36).slice(2, 6)}@unilag.edu.ng`;
    await page.goto("/auth");

    const createBtn = page.getByRole("button", { name: "Create account" });
    await expect(createBtn).toBeDisabled();

    const emailInput = page.getByLabel("Email address");
    await emailInput.fill("invalid-email");
    await expect(page.getByText("Enter a valid email address", { exact: true })).toBeVisible();
    await expect(createBtn).toBeDisabled();

    await emailInput.fill(`  ${uniqueEmail}  `);
    await expect(emailInput).toHaveValue(uniqueEmail);
    await expect(page.getByText("Enter a valid email address", { exact: true })).toHaveCount(0);
    await expect(createBtn).toBeDisabled();

    const passwordInput = page.getByLabel("Password");
    await passwordInput.fill("weak");
    await expect(page.getByText("Your password must contain:")).toBeVisible();
    await expect(page.getByText("At least one uppercase letter")).toBeVisible();
    await expect(page.getByText("At least one lowercase letter")).toBeVisible();
    await expect(page.getByText("At least one number")).toBeVisible();
    await expect(page.getByText("At least one special character")).toBeVisible();
    await expect(createBtn).toBeDisabled();

    await passwordInput.fill("  StrongStudyPass123!  ");
    await expect(passwordInput).toHaveValue("StrongStudyPass123!");
    await expect(page.getByText("Your password must contain:")).toHaveCount(0);
    await expect(createBtn).toBeEnabled();

    await createBtn.click();
    await expect(page).toHaveURL(/\/dashboard$/, { timeout: 25000 });
  });

  test("F1 logs in an existing user and allows retry after a wrong password with Q13 error alert", async ({
    page,
  }) => {
    const uniqueEmail = `login.${Date.now()}.${Math.random().toString(36).slice(2, 6)}@ui.edu.ng`;
    await page.goto("/auth");
    await page.getByLabel("Email address").fill(uniqueEmail);
    await page.getByLabel("Password").fill("CorrectPassword123!");
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page).toHaveURL(/\/dashboard$/, { timeout: 25000 });

    await page.goto("/auth");
    await page.getByRole("button", { name: "Log in" }).click();
    const loginBtn = page.getByRole("button", { name: "Continue with Email" });
    await expect(loginBtn).toBeDisabled();
    const emailInput = page.getByLabel("Email address");
    await emailInput.fill(uniqueEmail.toUpperCase());
    await expect(loginBtn).toBeDisabled();
    await page.getByLabel("Password").fill("WrongPassword000!");
    await expect(loginBtn).toBeEnabled();
    await loginBtn.click();
    await expect(emailInput).toHaveValue(uniqueEmail);

    const alert = page.getByRole("main").getByRole("alert");
    await expect(alert).toBeVisible({ timeout: 15000 });
    await expect(alert).toContainText("try again");

    await page.getByLabel("Password").fill("CorrectPassword123!");
    await page.getByRole("button", { name: "Continue with Email" }).click();
    await expect(page).toHaveURL(/\/dashboard$/, { timeout: 15000 });
  });

  test("S3 keeps Send reset link disabled until the email is valid, then shows a status message", async ({
    page,
  }) => {
    await page.goto("/auth");
    await page.getByRole("button", { name: "Log in" }).click();
    await page.getByRole("button", { name: "Forgot password?" }).click();

    const sendBtn = page.getByRole("button", { name: "Send reset link" });
    await expect(sendBtn).toBeDisabled();
    await page.getByLabel("Email address").fill("student@unilag");
    await expect(sendBtn).toBeDisabled();

    const emailInput = page.getByLabel("Email address");
    await emailInput.fill("Student.Test@UNILAG.edu.ng");
    await expect(sendBtn).toBeEnabled();
    await sendBtn.click();
    await expect(emailInput).toHaveValue("student.test@unilag.edu.ng");
    const status = page.getByRole("main").getByRole("status");
    await expect(status).toBeVisible({ timeout: 15000 });
    await expect(status).toContainText("Password reset instructions");
  });

  test("S3 manages controlled reset-password form state with mismatch alert and update status", async ({
    page,
  }) => {
    await page.goto("/auth");
    await page.getByRole("button", { name: "Log in" }).click();
    await page.getByRole("button", { name: "Forgot password?" }).click();
    await page.getByRole("button", { name: "Reset password" }).click();

    const resetBtn = page.getByRole("button", { name: "Reset password" });
    await expect(resetBtn).toBeDisabled();
    await page.getByLabel("New password", { exact: true }).fill("StrongNewPass123!");
    await expect(resetBtn).toBeDisabled();
    await page.getByLabel("Confirm new password").fill("MismatchPass999!");
    await expect(resetBtn).toBeEnabled();
    await resetBtn.click();

    const alert = page.getByRole("main").getByRole("alert");
    await expect(alert).toBeVisible();
    await expect(alert).toContainText("do not match");

    await page.getByLabel("Confirm new password").fill("StrongNewPass123!");
    await page.getByRole("button", { name: "Reset password" }).click();

    const status = page.getByRole("main").getByRole("status");
    await expect(status).toBeVisible();
    await expect(status).toContainText("password has been updated");
  });
});
