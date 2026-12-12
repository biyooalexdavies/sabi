import { test, expect, type Page } from "@playwright/test";
import "dotenv/config";
import pg from "pg";

const createdEmails: string[] = [];

async function cleanupTestUsers(emails: string[]) {
  if (!process.env.DATABASE_URL || emails.length === 0) return;
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  try {
    await client.connect();
    await client.query("DELETE FROM users WHERE email = ANY($1::text[])", [emails]);
  } catch {
    // Ignore DB cleanup errors when local PostgreSQL is stopped
  } finally {
    await client.end().catch(() => undefined);
  }
}

async function signUpToDashboard(page: Page, prefix: string) {
  const email = `${prefix}.${Date.now()}.${Math.random().toString(36).slice(2, 6)}@unilag.edu.ng`;
  createdEmails.push(email);
  await page.goto("/auth");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password").fill("StrongHistoryPass123!");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/dashboard$/, { timeout: 25000 });
}

test.describe("F7 Chat Persistence & S6 History Flow", () => {
  test.afterAll(async () => {
    await cleanupTestUsers(createdEmails);
  });

  test("F7 S6 persists chats into History, reloads saved threads, and deletes them immediately", async ({
    page,
  }) => {
    const savedThreads = new Map<
      string,
      {
        thread: {
          id: string;
          title: string;
          mode: string;
          lastProvider: string;
          lastModel: string;
          messageCount: number;
          createdAt: string;
          updatedAt: string;
        };
        messages: Array<{
          role: "user" | "assistant";
          content: string;
          provider: string | null;
          model: string | null;
          complexity: string | null;
          routeReason: string | null;
          classifiedBy: string | null;
          classifierModel: string | null;
          confidenceLabel: string | null;
          sources: Array<{ title: string; url: string; label: string; apaCitation: string }>;
        }>;
      }
    >();

    await page.route("**/api/chat/auto", async (route) => {
      const body = JSON.parse(route.request().postData() ?? "{}") as { question?: string };
      const threadId = "cht_e2e_osmosis_1";
      const nowIso = new Date().toISOString();
      const questionText = body.question ?? "What is osmosis?";
      const answerText = "Osmosis is water movement across a semi-permeable membrane.";

      savedThreads.set(threadId, {
        thread: {
          id: threadId,
          title: questionText,
          mode: "ask",
          lastProvider: "gemini",
          lastModel: "gemini-3.6-flash",
          messageCount: 2,
          createdAt: nowIso,
          updatedAt: nowIso,
        },
        messages: [
          {
            role: "user",
            content: questionText,
            provider: null,
            model: null,
            complexity: null,
            routeReason: null,
            classifiedBy: null,
            classifierModel: null,
            confidenceLabel: null,
            sources: [],
          },
          {
            role: "assistant",
            content: answerText,
            provider: "gemini",
            model: "gemini-3.6-flash",
            complexity: "easy",
            routeReason: "Introductory biology definition",
            classifiedBy: "ai",
            classifierModel: "gemini-3.1-flash-lite",
            confidenceLabel: "Verified",
            sources: [],
          },
        ],
      });

      const ndjson = [
        JSON.stringify({
          type: "routed",
          provider: "gemini",
          complexity: "easy",
          tier: "flash",
          model: "gemini-3.6-flash",
          reason: "Introductory biology definition",
          classifiedBy: "ai",
          classifierModel: "gemini-3.1-flash-lite",
        }),
        JSON.stringify({ type: "delta", text: answerText }),
        JSON.stringify({
          type: "done",
          threadId,
          provider: "gemini",
          complexity: "easy",
          tier: "flash",
          model: "gemini-3.6-flash",
          routeReason: "Introductory biology definition",
          classifiedBy: "ai",
          classifierModel: "gemini-3.1-flash-lite",
          confidenceLabel: "Verified",
          sources: [],
          searchEntryPointHtml: null,
        }),
      ].join("\n");

      await route.fulfill({
        status: 200,
        contentType: "application/x-ndjson",
        body: `${ndjson}\n`,
      });
    });

    await page.route("**/api/chats**", async (route) => {
      const url = new URL(route.request().url());
      const method = route.request().method();
      const parts = url.pathname.split("/").filter(Boolean);
      const threadId = parts.length === 3 ? parts[2] : null;

      if (!threadId && method === "GET") {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            ok: true,
            threads: [...savedThreads.values()].map((item) => item.thread),
          }),
        });
        return;
      }

      if (threadId && method === "GET") {
        const entry = savedThreads.get(threadId);
        await route.fulfill({
          status: entry ? 200 : 404,
          contentType: "application/json",
          body: JSON.stringify(entry ? { ok: true, ...entry } : { ok: false, error: "Not found" }),
        });
        return;
      }

      if (threadId && method === "DELETE") {
        savedThreads.delete(threadId);
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ ok: true, deletedId: threadId }),
        });
        return;
      }

      await route.continue();
    });

    await signUpToDashboard(page, "f7hist");
    await page.getByLabel("Chat question input").fill("What is osmosis?");
    await page.getByRole("button", { name: "Send message" }).click();

    await expect(
      page.getByText("Osmosis is water movement across a semi-permeable membrane."),
    ).toBeVisible();

    const menuBtn = page.getByRole("button", { name: "Open sidebar menu" });
    if (await menuBtn.isVisible()) await menuBtn.click();
    await page.getByRole("button", { name: "+ New chat" }).click();
    await expect(
      page.getByRole("heading", { name: "How can Sabi help you study today?" }),
    ).toBeVisible();

    if (await menuBtn.isVisible()) await menuBtn.click();
    await page.getByRole("button", { name: "History" }).click();

    await expect(page.getByRole("heading", { name: "Chat history" })).toBeVisible();
    await expect(
      page.getByRole("list", { name: "Saved chat threads" }).getByText("What is osmosis?"),
    ).toBeVisible();

    await page.getByRole("button", { name: "Open chat" }).click();
    await expect(
      page.getByText("Osmosis is water movement across a semi-permeable membrane."),
    ).toBeVisible();

    if (await menuBtn.isVisible()) await menuBtn.click();
    await page.getByRole("button", { name: "History" }).click();
    await page.getByRole("button", { name: "Delete" }).click();

    await expect(
      page.getByRole("region", { name: "Chat history" }).getByText("[No past chats yet]"),
    ).toBeVisible();
  });
});
