export type AnswerBlock =
  | { type: "title"; text: string }
  | { type: "heading"; text: string }
  | { type: "paragraph"; text: string }
  | { type: "numbered-list"; items: string[] };

export interface InlineSegment {
  text: string;
  emphasized: boolean;
}

const NUMBERED_ITEM_PATTERN = /^\d+\.\s+(.*)$/;
const DIVIDER_LINE_PATTERN = /^[-_*]{3,}$/;

function sanitizeDisplayText(raw: string): string {
  return raw
    .replace(/(\d)[\u2014\u2013](\d)/g, "$1-$2")
    .replace(/ *[\u2014\u2013] */g, ", ")
    .replace(/\*+/g, "");
}

function flushParagraph(lines: string[], blocks: AnswerBlock[]): void {
  if (lines.length === 0) return;
  blocks.push({ type: "paragraph", text: lines.join(" ") });
  lines.length = 0;
}

function flushList(items: string[], blocks: AnswerBlock[]): void {
  if (items.length === 0) return;
  blocks.push({ type: "numbered-list", items: [...items] });
  items.length = 0;
}

export function parseAnswerBlocks(rawText: string): AnswerBlock[] {
  const cleaned = sanitizeDisplayText(rawText);
  const lines = cleaned.split(/\r?\n/);
  const blocks: AnswerBlock[] = [];
  const paragraphLines: string[] = [];
  const listItems: string[] = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || DIVIDER_LINE_PATTERN.test(line)) {
      flushParagraph(paragraphLines, blocks);
      flushList(listItems, blocks);
      continue;
    }
    if (line.startsWith("# ") && !line.startsWith("##")) {
      flushParagraph(paragraphLines, blocks);
      flushList(listItems, blocks);
      blocks.push({ type: "title", text: line.slice(2).trim() });
      continue;
    }
    if (line.startsWith("## ") || line.startsWith("### ")) {
      flushParagraph(paragraphLines, blocks);
      flushList(listItems, blocks);
      blocks.push({ type: "heading", text: line.replace(/^#{2,6}\s+/, "").trim() });
      continue;
    }
    const listMatch = NUMBERED_ITEM_PATTERN.exec(line);
    if (listMatch) {
      flushParagraph(paragraphLines, blocks);
      listItems.push(listMatch[1].trim());
      continue;
    }
    flushList(listItems, blocks);
    paragraphLines.push(line);
  }

  flushParagraph(paragraphLines, blocks);
  flushList(listItems, blocks);
  return blocks;
}

export function parseInlineEmphasis(text: string): InlineSegment[] {
  const cleaned = sanitizeDisplayText(text);
  const parts = cleaned.split(/(__[^_\n]+__)/g);
  const segments: InlineSegment[] = [];

  for (const part of parts) {
    if (!part) continue;
    if (part.startsWith("__") && part.endsWith("__") && part.length > 4) {
      segments.push({ text: part.slice(2, -2), emphasized: true });
    } else {
      segments.push({ text: part.replace(/__/g, ""), emphasized: false });
    }
  }
  return segments;
}

