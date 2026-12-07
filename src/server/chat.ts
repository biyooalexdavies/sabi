import type { GenerateContentResponse } from "@google/genai";
import type { AiModelTier } from "@/config/ai";
import {
  generateGroundedAnswer,
  streamGroundedAnswer,
  type ApprovedAiPayload,
  type GroundingSourceCandidate,
} from "@/server/ai-door";
import { Q11_CITATION_CHECK_TIMEOUT_MS } from "@/server/limits";

export type ConfidenceLabel = "Well supported" | "Limited sources" | "Not sure";
export type SourceKindLabel = "Verified publication" | "Web page";

export interface CheckedChatSource {
  title: string;
  url: string;
  domain: string;
  label: SourceKindLabel;
  apaCitation: string;
}

export type ChatServiceResult =
  | {
      ok: true;
      tier: AiModelTier;
      text: string;
      confidenceLabel: ConfidenceLabel;
      sources: CheckedChatSource[];
      searchEntryPointHtml: string | null;
    }
  | { ok: false; error: string };

export type ChatStreamFrame =
  | { type: "delta"; text: string }
  | {
      type: "done";
      tier: AiModelTier;
      confidenceLabel: ConfidenceLabel;
      sources: CheckedChatSource[];
      searchEntryPointHtml: string | null;
    }
  | { type: "error"; error: string };

export type SourceVerifierFn = (
  url: string,
  timeoutMs: number,
) => Promise<{ ok: boolean; finalUrl: string }>;

const ACADEMIC_OR_OFFICIAL_DOMAIN =
  /(^|\.)(edu\.ng|gov\.ng|doi\.org|ncbi\.nlm\.nih\.gov|pubmed\.ncbi\.nlm\.nih\.gov|arxiv\.org|scielo\.org|doaj\.org|openalex\.org|crossref\.org)$/i;

function extractDomain(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return "";
  }
}

export function classifySourceKind(domain: string): SourceKindLabel {
  // TODO-confirm: scholarly index Crossref/OpenAlex DOI confirmation will expand this in F4
  return ACADEMIC_OR_OFFICIAL_DOMAIN.test(domain) ? "Verified publication" : "Web page";
}

export function formatApaSourceReference(params: {
  title: string;
  finalUrl: string;
  domain: string;
}): string {
  const site = params.domain || "Web source";
  const cleanTitle = params.title.trim() || site;
  return `${site}. (n.d.). ${cleanTitle}. ${params.finalUrl}`;
}

export function classifyConfidenceLabel(
  sources: ReadonlyArray<CheckedChatSource>,
): ConfidenceLabel {
  if (sources.length === 0) return "Not sure";
  const uniqueDomains = new Set(sources.map((s) => s.domain).filter(Boolean));
  const hasAcademicOrOfficial = sources.some((s) => s.label === "Verified publication");
  if (uniqueDomains.size >= 2 && hasAcademicOrOfficial) {
    return "Well supported";
  }
  return "Limited sources";
}

export async function defaultVerifySourceUrl(
  url: string,
  timeoutMs: number = Q11_CITATION_CHECK_TIMEOUT_MS,
): Promise<{ ok: boolean; finalUrl: string }> {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return { ok: false, finalUrl: url };
    }
    const signal = AbortSignal.timeout(timeoutMs);
    let response = await fetch(url, { method: "HEAD", redirect: "follow", signal });
    if (response.status === 405) {
      response = await fetch(url, { method: "GET", redirect: "follow", signal });
    }
    return { ok: response.ok, finalUrl: response.url || url };
  } catch {
    return { ok: false, finalUrl: url };
  }
}

export async function verifyAndFormatSources(
  candidates: ReadonlyArray<GroundingSourceCandidate>,
  verifyFn: SourceVerifierFn = defaultVerifySourceUrl,
): Promise<CheckedChatSource[]> {
  if (candidates.length === 0) return [];
  const checks = await Promise.all(
    candidates.map(async (candidate) => {
      const check = await verifyFn(candidate.url, Q11_CITATION_CHECK_TIMEOUT_MS);
      if (!check.ok) return null;
      const domain = extractDomain(check.finalUrl);
      if (!domain) return null;
      const label = classifySourceKind(domain);
      return {
        title: candidate.title,
        url: check.finalUrl,
        domain,
        label,
        apaCitation: formatApaSourceReference({
          title: candidate.title,
          finalUrl: check.finalUrl,
          domain,
        }),
      };
    }),
  );

  const seenUrls = new Set<string>();
  const verified: CheckedChatSource[] = [];
  for (const item of checks) {
    if (item && !seenUrls.has(item.url)) {
      seenUrls.add(item.url);
      verified.push(item);
    }
  }
  return verified;
}

export async function runSabiChat(
  rawInput: unknown,
  options?: {
    env?: Record<string, string | undefined>;
    generateContentFn?: (payload: ApprovedAiPayload) => Promise<GenerateContentResponse>;
    verifySourceUrlFn?: SourceVerifierFn;
  },
): Promise<ChatServiceResult> {
  const aiResult = await generateGroundedAnswer(rawInput, {
    env: options?.env,
    generateContentFn: options?.generateContentFn,
  });
  if (!aiResult.ok) return aiResult;

  const sources = await verifyAndFormatSources(aiResult.sources, options?.verifySourceUrlFn);
  const confidenceLabel = classifyConfidenceLabel(sources);
  return {
    ok: true,
    tier: aiResult.tier,
    text: aiResult.text,
    confidenceLabel,
    sources,
    searchEntryPointHtml: aiResult.searchEntryPointHtml,
  };
}

export async function* streamSabiChat(
  rawInput: unknown,
  options?: {
    env?: Record<string, string | undefined>;
    generateContentStreamFn?: (
      payload: ApprovedAiPayload,
    ) => AsyncIterable<GenerateContentResponse> | Promise<AsyncIterable<GenerateContentResponse>>;
    verifySourceUrlFn?: SourceVerifierFn;
  },
): AsyncGenerator<ChatStreamFrame> {
  for await (const event of streamGroundedAnswer(rawInput, {
    env: options?.env,
    generateContentStreamFn: options?.generateContentStreamFn,
  })) {
    if (event.type === "error") {
      yield { type: "error", error: event.error };
      return;
    }
    if (event.type === "delta") {
      yield { type: "delta", text: event.text };
      continue;
    }
    const sources = await verifyAndFormatSources(
      event.grounding.sources,
      options?.verifySourceUrlFn,
    );
    yield {
      type: "done",
      tier: event.tier,
      confidenceLabel: classifyConfidenceLabel(sources),
      sources,
      searchEntryPointHtml: event.grounding.searchEntryPointHtml,
    };
  }
}
