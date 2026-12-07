import { describe, it, expect, beforeEach } from "vitest";
import type { GenerateContentResponse } from "@google/genai";
import {
  classifyConfidenceLabel,
  runSabiChat,
  streamSabiChat,
  type ChatStreamFrame,
} from "@/server/chat";
import { clearRecordedLogs } from "@/server/logger";

describe("F3 F4 F10 Verified Chat Service", () => {
  beforeEach(() => {
    clearRecordedLogs();
  });

  it("E6 treats responses without grounding metadata as Not sure with zero sources", async () => {
    const res = await runSabiChat(
      { userId: "usr_chat_1", question: "What is scarcity in Economics?" },
      {
        env: { GEMINI_API_KEY: "test-key" },
        generateContentFn: async () =>
          ({ text: "Scarcity is the basic economic problem." }) as GenerateContentResponse,
      },
    );

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.confidenceLabel).toBe("Not sure");
      expect(res.sources).toEqual([]);
    }
  });

  it("F4 F10 E7 drops dead links, resolves redirects, builds APA citations, and computes confidence labels", async () => {
    const res = await runSabiChat(
      {
        userId: "usr_chat_2",
        question: "Explain Nigeria Data Protection Act 2023",
        mode: "research",
      },
      {
        env: { GEMINI_API_KEY: "test-key" },
        generateContentFn: async () =>
          ({
            text: "The NDPA 2023 establishes data privacy rules in Nigeria.",
            candidates: [
              {
                groundingMetadata: {
                  searchEntryPoint: { renderedContent: "<div>Search Suggestions</div>" },
                  groundingChunks: [
                    { web: { uri: "https://redirect.example/ndpa", title: "NDPA Official Brief" } },
                    { web: { uri: "https://redirect.example/law", title: "Law Journal Review" } },
                    { web: { uri: "https://dead.example/404", title: "Broken Link" } },
                  ],
                },
              },
            ],
          }) as unknown as GenerateContentResponse,
        verifySourceUrlFn: async (url) => {
          if (url.includes("ndpa")) {
            return { ok: true, finalUrl: "https://ndpc.gov.ng/ndpa-2023" };
          }
          if (url.includes("law")) {
            return { ok: true, finalUrl: "https://law.unilag.edu.ng/privacy-review" };
          }
          return { ok: false, finalUrl: url };
        },
      },
    );

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.tier).toBe("long");
      expect(res.confidenceLabel).toBe("Well supported");
      expect(res.sources).toHaveLength(2);
      expect(res.sources[0]?.url).toBe("https://ndpc.gov.ng/ndpa-2023");
      expect(res.sources[0]?.label).toBe("Verified publication");
      expect(res.sources[0]?.apaCitation).toBe(
        "ndpc.gov.ng. (n.d.). NDPA Official Brief. https://ndpc.gov.ng/ndpa-2023",
      );
      expect(res.searchEntryPointHtml).toBe("<div>Search Suggestions</div>");
    }

    expect(
      classifyConfidenceLabel([
        {
          title: "Blog Post",
          url: "https://notes.example.com/1",
          domain: "notes.example.com",
          label: "Web page",
          apaCitation: "notes.example.com. (n.d.). Blog Post. https://notes.example.com/1",
        },
      ]),
    ).toBe("Limited sources");
  });

  it("F3 Q11 streams answer text deltas before yielding final verified sources", async () => {
    const frames: ChatStreamFrame[] = [];
    async function* fakeChunks() {
      yield { text: "Opportunity cost " } as GenerateContentResponse;
      yield {
        text: "is the next best alternative.",
        candidates: [
          {
            groundingMetadata: {
              groundingChunks: [
                { web: { uri: "https://econ.unilag.edu.ng/notes", title: "UNILAG Econ 101" } },
              ],
            },
          },
        ],
      } as unknown as GenerateContentResponse;
    }

    for await (const frame of streamSabiChat(
      { userId: "usr_chat_3", question: "Define opportunity cost" },
      {
        env: { GEMINI_API_KEY: "test-key" },
        generateContentStreamFn: () => fakeChunks(),
        verifySourceUrlFn: async (url) => ({ ok: true, finalUrl: url }),
      },
    )) {
      frames.push(frame);
    }

    expect(frames.map((f) => f.type)).toEqual(["delta", "delta", "done"]);
    const last = frames[2];
    expect(last?.type).toBe("done");
    if (last?.type === "done") {
      expect(last.confidenceLabel).toBe("Limited sources");
      expect(last.sources).toHaveLength(1);
      expect(last.sources[0]?.url).toBe("https://econ.unilag.edu.ng/notes");
    }
  });
});
