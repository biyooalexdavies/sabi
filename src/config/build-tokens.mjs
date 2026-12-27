import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const INPUT_PATH = resolve(process.cwd(), "design-tokens.tokens.json");
const OUTPUT_PATH = resolve(process.cwd(), "src/app/design-tokens.css");

function toKebabCase(segment) {
  return segment
    .trim()
    .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
    .replace(/[\s_]+/g, "-")
    .toLowerCase();
}

function formatTokenValue(token) {
  if (token.type === "dimension") {
    return token.value === 0 ? "0" : `${token.value}px`;
  }
  if (token.type === "number") {
    return String(token.value);
  }
  if (token.type === "string" && typeof token.value === "string") {
    if (token.value === "Inter") {
      return '"Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    }
    return token.value;
  }
  return String(token.value);
}

function collectCssVariables(node, pathParts = [], lines = []) {
  if (node && typeof node === "object" && "type" in node && "value" in node) {
    const varName = `--${pathParts.map(toKebabCase).join("-")}`;
    lines.push(`  ${varName}: ${formatTokenValue(node)};`);
    return lines;
  }
  if (node && typeof node === "object") {
    for (const [key, child] of Object.entries(node)) {
      collectCssVariables(child, [...pathParts, key], lines);
    }
  }
  return lines;
}

const raw = readFileSync(INPUT_PATH, "utf8");
const parsed = JSON.parse(raw);
const declarations = collectCssVariables(parsed);

const cssOutput = [
  "/* Generated from design-tokens.tokens.json via src/config/build-tokens.mjs */",
  ":root {",
  ...declarations,
  "}",
  "",
].join("\n");

writeFileSync(OUTPUT_PATH, cssOutput, "utf8");
process.stdout.write(
  `Generated ${declarations.length} CSS variables in src/app/design-tokens.css\n`,
);
