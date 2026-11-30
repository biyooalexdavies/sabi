import { test, expect } from "@playwright/test";

test.describe("Marketing Homepage", () => {
  test("header renders with wordmark, nav links, and single Get Started CTA button", async ({
    page,
  }) => {
    await page.goto("/");
    const brandBtn = page.getByRole("button", { name: "Sabi Home" });
    await expect(brandBtn).toBeVisible();
    await expect(brandBtn.locator("svg")).toBeVisible();
    await expect(brandBtn).toContainText("Sabi");
    await expect(page.getByRole("button", { name: "Pricing", includeHidden: true })).toBeAttached();
    await expect(
      page.getByRole("button", { name: "Testimonials", includeHidden: true }),
    ).toBeAttached();
    await expect(page.getByRole("button", { name: "About", includeHidden: true })).toBeAttached();
    await expect(page.getByRole("button", { name: "FAQ", includeHidden: true })).toBeAttached();
    const headerNav = page.getByRole("navigation", {
      name: "Marketing navigation",
      includeHidden: true,
    });
    await expect(
      headerNav.getByRole("link", { name: "Get Started", exact: true, includeHidden: true }),
    ).toBeAttached();
    await expect(headerNav.getByRole("link", { name: "Login", includeHidden: true })).toHaveCount(
      0,
    );
    await expect(headerNav.getByRole("link", { name: "Sign up", includeHidden: true })).toHaveCount(
      0,
    );
  });

  test("hero fills initial screen height, centers content, and footer renders below with legal links", async ({
    page,
  }) => {
    await page.goto("/");
    const heroHeading = page.getByRole("heading", { name: "Sabi", exact: true });
    await expect(heroHeading).toHaveCSS("text-align", "center");

    const heroDescription = page.getByText("AI study companion for Nigerian undergraduates.");
    await expect(heroDescription).toBeVisible();
    await expect(heroDescription).toHaveCSS("white-space", "nowrap");

    const heroMain = page.getByRole("main");
    await expect(heroMain.getByRole("link", { name: "Get Started", exact: true })).toBeVisible();
    await expect(heroMain.getByRole("button", { name: "Learn more" })).toHaveCount(0);

    const bodyStyle = await page.evaluate(() => {
      const style = window.getComputedStyle(document.body);
      return {
        fontFamily: style.fontFamily,
        letterSpacing: parseFloat(style.letterSpacing),
      };
    });
    expect(bodyStyle.fontFamily).toContain("Google Sans");
    expect(bodyStyle.letterSpacing).toBeLessThan(-0.35);

    const footer = page.getByRole("contentinfo");
    const footerBox = await footer.boundingBox();
    const clientHeight = await page.evaluate(() => document.documentElement.clientHeight);
    expect(footerBox).not.toBeNull();
    expect(footerBox!.y).toBeGreaterThanOrEqual(clientHeight - 1);

    const privacyLink = footer.getByRole("link", { name: "Privacy Policy" });
    await expect(privacyLink).toHaveAttribute("href", "/privacy");
    await expect(footer.getByRole("link", { name: "Terms of Service" })).toHaveAttribute(
      "href",
      "/terms",
    );
    await expect(footer.getByRole("link", { name: "Refund Policy" })).toHaveAttribute(
      "href",
      "/refund",
    );

    await privacyLink.hover();
    await expect(privacyLink).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    await expect(privacyLink).toHaveCSS("color", "rgb(0, 0, 0)");
    await expect(privacyLink).toHaveCSS("opacity", "0.65");
  });

  test("mobile menu button toggles navigation menu", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto("/");
    const menuBtn = page.getByRole("button", { name: "Toggle navigation menu" });
    await expect(menuBtn).toBeVisible();
    await menuBtn.click();
    await expect(page.getByRole("navigation", { name: "Marketing navigation" })).toBeVisible();
    await menuBtn.click();
  });

  test("navigation links have 400ms transition and invert colors without underline on hover", async ({
    page,
  }) => {
    await page.goto("/");
    const menuBtn = page.getByRole("button", { name: "Toggle navigation menu" });
    if (await menuBtn.isVisible()) {
      await menuBtn.click();
    }
    const navLink = page.getByRole("button", { name: "Pricing" });
    const transitionDuration = await navLink.evaluate((el) => {
      return window.getComputedStyle(el).transitionDuration;
    });
    expect(transitionDuration).toBe("0.4s");

    await navLink.hover();
    await expect(navLink).toHaveCSS("background-color", "rgb(0, 0, 0)");
    await expect(navLink).toHaveCSS("color", "rgb(255, 255, 255)");
    await expect(navLink).toHaveCSS("text-decoration-line", "none");
  });
});
