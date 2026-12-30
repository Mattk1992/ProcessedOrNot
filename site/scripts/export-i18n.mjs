/**
 * Export flat translation maps from client translations.ts to shared/i18n/*.json
 * Run from repo root: node site/scripts/export-i18n.mjs
 */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { createRequire } from "module";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.join(__dirname, "../..");
const translationsPath = path.join(
  repoRoot,
  "site/client/src/lib/translations.ts",
);
const outDir = path.join(repoRoot, "shared/i18n");

// Dynamic import won't parse TS — extract the translations object with a lightweight parser.
const source = fs.readFileSync(translationsPath, "utf8");
const start = source.indexOf("export const translations");
if (start < 0) {
  throw new Error("Could not find export const translations");
}

const langs = ["en", "es", "fr", "de", "zh", "ja", "nl"];
fs.mkdirSync(outDir, { recursive: true });

for (const lang of langs) {
  const langStart = source.indexOf(`${lang}: {`);
  if (langStart < 0) {
    console.warn(`Missing language block: ${lang}`);
    continue;
  }
  let depth = 0;
  let i = source.indexOf("{", langStart);
  const begin = i;
  for (; i < source.length; i++) {
    const ch = source[i];
    if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) {
        i++;
        break;
      }
    }
  }
  const block = source.slice(begin, i);
  const entries = {};
  const lineRe = /['"]([^'"]+)['"]\s*:\s*['"]((?:\\.|[^'\\])*)['"]/g;
  let m;
  while ((m = lineRe.exec(block)) !== null) {
    entries[m[1]] = m[2]
      .replace(/\\n/g, "\n")
      .replace(/\\'/g, "'")
      .replace(/\\"/g, '"');
  }
  fs.writeFileSync(
    path.join(outDir, `${lang}.json`),
    `${JSON.stringify(entries, null, 2)}\n`,
  );
  console.log(`Wrote ${lang}.json (${Object.keys(entries).length} keys)`);
}