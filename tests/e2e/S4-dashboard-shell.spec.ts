import { test, expect } from "@playwright/test";

test.describe("S4 Dashboard Shell", () => {
  test("dashboard shell renders sidebar with wordmark, new chat, empty chats, and logout", async ({
    page,
  }) => {
    await page.goto("/dashboard");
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
    await expect(page.getByRole("link", { name: "Log out", includeHidden: true })).toBeAttached();
  });

  test("dashboard renders empty state with inert input and send button", async ({ page }) => {
    await page.goto("/dashboard");
    await expect(
      page.getByRole("heading", { name: "How can Sabi help you study today?" }),
    ).toBeVisible();
    const chatInput = page.getByLabel("Chat question input");
    await expect(chatInput).toBeVisible();
    await expect(chatInput).toHaveAttribute("readonly");
    const sendButton = page.getByRole("button", { name: "Send message" });
    await expect(sendButton).toBeVisible();
  });

  test("mobile view shows menu button to open sidebar drawer", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto("/dashboard");
    const menuBtn = page.getByRole("button", { name: "Open sidebar menu" });
    await expect(menuBtn).toBeVisible();
    await menuBtn.click();
    await expect(page.getByRole("complementary", { name: "Dashboard sidebar" })).toBeVisible();
  });
});
